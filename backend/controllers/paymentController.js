import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import Appointment from '../models/Appointment.js'
import AuditLog from '../models/AuditLog.js'
import Payment from '../models/Payment.js'
import { recordAudit } from '../services/auditLogService.js'

const paymentMethods = ['bkash', 'nagad', 'card']

const getDemoCheckoutUrl = (paymentId) => {
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173'
  const checkoutUrl = new URL('/payment/demo', clientOrigin)
  checkoutUrl.searchParams.set('paymentId', paymentId)
  return checkoutUrl.toString()
}

const getPaymentResponse = (payment) => ({
  _id: payment._id,
  appointment: payment.appointment,
  provider: payment.provider,
  method: payment.method,
  cardBrand: payment.cardBrand,
  amount: payment.amount,
  currency: payment.currency,
  status: payment.status,
  merchantTransactionId: payment.merchantTransactionId,
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt,
})

export const initiatePayment = async (req, res, next) => {
  try {
    const { appointmentId, method, cardBrand } = req.body

    if (!mongoose.Types.ObjectId.isValid(appointmentId)) {
      return res.status(400).json({ message: 'A valid appointment is required.' })
    }

    if (!paymentMethods.includes(method)) {
      return res.status(400).json({ message: 'Choose a supported demo payment method.' })
    }

    const appointment = await Appointment.findOne({
      _id: appointmentId,
      patient: req.user._id,
    })
    if (!appointment) {
      return res.status(404).json({ message: 'Appointment not found.' })
    }
    if (appointment.status !== 'Pending') {
      return res.status(409).json({ message: 'Only pending appointments can be paid.' })
    }

    const paidPayment = await Payment.findOne({
      appointment: appointment._id,
      status: 'Paid',
    }).lean()
    if (paidPayment) {
      return res.status(409).json({ message: 'This appointment already has a successful payment.' })
    }

    const pendingPayment = await Payment.findOne({
      appointment: appointment._id,
      status: 'Pending',
    }).lean()
    if (pendingPayment) {
      if (pendingPayment.provider !== 'demo') {
        return res.status(409).json({
          message: 'A previous non-demo payment is still pending. It cannot be processed in demo mode.',
        })
      }
      return res.json({
        payment: getPaymentResponse(pendingPayment),
        checkoutUrl: getDemoCheckoutUrl(pendingPayment._id),
        demoMode: true,
      })
    }

    const payment = await Payment.create({
      appointment: appointment._id,
      patient: req.user._id,
      provider: 'demo',
      method,
      cardBrand: method === 'card' ? cardBrand : undefined,
      amount: appointment.fee,
      currency: 'BDT',
      status: 'Pending',
      merchantTransactionId: `DEMO-${randomUUID().toUpperCase()}`,
    })

    await recordAudit({
      action: 'Demo payment initiated',
      userId: req.user._id,
      userRole: 'Patient',
      relatedRecordId: payment._id,
      module: 'payments',
      operationType: 'CREATE',
    })

    res.status(201).json({
      payment: getPaymentResponse(payment),
      checkoutUrl: getDemoCheckoutUrl(payment._id),
      demoMode: true,
    })
  } catch (error) {
    next(error)
  }
}

export const completeDemoPayment = async (req, res, next) => {
  try {
    const { id } = req.params
    const { outcome } = req.body

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'A valid demo payment is required.' })
    }
    if (!['success', 'failure'].includes(outcome)) {
      return res.status(400).json({ message: 'Choose a simulated success or failure outcome.' })
    }

    const payment = await Payment.findOne({
      _id: id,
      patient: req.user._id,
      provider: 'demo',
    }).lean()
    if (!payment) {
      return res.status(404).json({ message: 'Demo payment not found.' })
    }
    if (payment.status !== 'Pending') {
      return res.status(409).json({ message: 'This demo payment has already been processed.' })
    }

    const appointment = await Appointment.findOne({
      _id: payment.appointment,
      patient: req.user._id,
    })
    if (!appointment) {
      return res.status(404).json({ message: 'The appointment for this payment was not found.' })
    }
    if (appointment.status !== 'Pending') {
      return res.status(409).json({ message: 'This appointment can no longer be paid.' })
    }

    const status = outcome === 'success' ? 'Paid' : 'Failed'
    const updatedPayment = await Payment.findOneAndUpdate(
      { _id: payment._id, patient: req.user._id, provider: 'demo', status: 'Pending' },
      { $set: { status } },
      { new: true },
    )
    if (!updatedPayment) {
      return res.status(409).json({ message: 'This demo payment has already been processed.' })
    }

    let updatedAppointment = appointment
    if (outcome === 'success') {
      updatedAppointment = await Appointment.findOneAndUpdate(
        { _id: appointment._id, patient: req.user._id, status: 'Pending' },
        { $set: { status: 'Confirmed' } },
        { new: true },
      )

      if (!updatedAppointment) {
        const currentAppointment = await Appointment.findById(appointment._id).lean()
        if (currentAppointment?.status !== 'Confirmed') {
          await Payment.findOneAndUpdate(
            { _id: updatedPayment._id, status: 'Paid' },
            { $set: { status: 'Failed' } },
          )
          return res.status(409).json({ message: 'The appointment changed before the demo payment completed.' })
        }
        updatedAppointment = currentAppointment
      }
    }

    await recordAudit({
      action: outcome === 'success' ? 'Demo payment succeeded' : 'Demo payment failed',
      userId: req.user._id,
      userRole: 'Patient',
      relatedRecordId: updatedPayment._id,
      module: 'payments',
      operationType: 'UPDATE',
    })

    if (outcome === 'success') {
      await recordAudit({
        action: 'Appointment confirmed after demo payment',
        userId: req.user._id,
        userRole: 'Patient',
        relatedRecordId: updatedAppointment._id,
        module: 'appointments',
        operationType: 'UPDATE',
      })
    }

    res.json({
      payment: getPaymentResponse(updatedPayment),
      appointment: {
        _id: updatedAppointment._id,
        status: updatedAppointment.status,
      },
    })
  } catch (error) {
    next(error)
  }
}

export const getMyPayments = async (req, res, next) => {
  try {
    const payments = await Payment.find({ patient: req.user._id })
      .select('appointment provider method cardBrand amount currency status merchantTransactionId createdAt updatedAt')
      .sort({ createdAt: -1 })
      .lean()

    res.json(payments)
  } catch (error) {
    next(error)
  }
}

export const getMyPayment = async (req, res, next) => {
  try {
    const payment = await Payment.findOne({
      _id: req.params.id,
      patient: req.user._id,
    })
      .select('appointment provider method cardBrand amount currency status merchantTransactionId createdAt updatedAt')
      .lean()

    if (!payment) {
      return res.status(404).json({ message: 'Payment not found.' })
    }

    res.json(payment)
  } catch (error) {
    next(error)
  }
}

export const getAdminPayments = async (_req, res, next) => {
  try {
    const payments = await Payment.find()
      .sort({ createdAt: -1 })
      .populate({ path: 'patient', select: 'fullName email' })
      .populate({
        path: 'appointment',
        select: 'doctor appointmentDate appointmentTime fee status',
        populate: { path: 'doctor', select: 'name speciality' },
      })
      .lean()

    res.json(payments)
  } catch (error) {
    next(error)
  }
}
