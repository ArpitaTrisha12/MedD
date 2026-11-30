import assert from 'node:assert/strict'
import test from 'node:test'
import Appointment from '../models/Appointment.js'
import AuditLog from '../models/AuditLog.js'
import Payment from '../models/Payment.js'
import {
  completeDemoPayment,
  getAdminPayments,
  initiatePayment,
} from '../controllers/paymentController.js'
import paymentRoutes from '../routes/paymentRoutes.js'

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode
    return this
  },
  json(body) {
    this.body = body
    return this
  },
})

const createLeanResult = (value) => ({ lean: async () => value })

test('Payment schema supports demo records and unique transaction references', () => {
  assert.equal(Payment.collection.name, 'payments')
  assert.equal(Payment.schema.path('provider').enumValues.includes('demo'), true)
  assert.equal(
    Payment.schema.path('status').enumValues.join(','),
    'Pending,Paid,Failed,Cancelled',
  )
  assert.equal(Payment.schema.path('merchantTransactionId').options.unique, true)
  assert.equal(Payment.schema.path('gatewaySessionId').options.select, false)
  assert.equal(Payment.schema.path('cardNumber'), undefined)
  assert.equal(Payment.schema.path('cvv'), undefined)
  const activePaymentIndex = Payment.schema.indexes().find(
    ([, options]) => options.name === 'appointment_single_active_payment',
  )
  assert.deepEqual(activePaymentIndex[1].partialFilterExpression, {
    status: { $in: ['Pending', 'Paid'] },
  })
})

test('checkout creates a pending demo payment using the appointment fee and an internal URL', async () => {
  const originals = {
    appointmentFindOne: Appointment.findOne,
    paymentFindOne: Payment.findOne,
    paymentCreate: Payment.create,
    auditCreate: AuditLog.create,
    clientOrigin: process.env.CLIENT_ORIGIN,
    fetch: globalThis.fetch,
  }
  const appointment = {
    _id: '507f1f77bcf86cd799439012',
    fee: 700,
    status: 'Pending',
  }
  let createdPayment
  let auditEntry
  let fetchCalled = false
  process.env.CLIENT_ORIGIN = 'https://medd.example.test'
  Appointment.findOne = async () => appointment
  Payment.findOne = () => createLeanResult(null)
  Payment.create = async (document) => {
    createdPayment = {
      ...document,
      _id: '507f1f77bcf86cd799439013',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    }
    return createdPayment
  }
  AuditLog.create = async (entry) => {
    auditEntry = entry
    return entry
  }
  globalThis.fetch = async () => {
    fetchCalled = true
    throw new Error('Demo checkout must not make an external request.')
  }

  try {
    const res = createResponse()
    await initiatePayment(
      {
        body: {
          appointmentId: appointment._id,
          method: 'nagad',
          amount: 1,
        },
        user: { _id: '507f1f77bcf86cd799439011' },
      },
      res,
      (error) => { throw error },
    )

    assert.equal(res.statusCode, 201)
    assert.equal(createdPayment.provider, 'demo')
    assert.equal(createdPayment.method, 'nagad')
    assert.equal(createdPayment.amount, 700)
    assert.equal(createdPayment.status, 'Pending')
    assert.match(createdPayment.merchantTransactionId, /^DEMO-[0-9A-F-]{36}$/)
    assert.equal(res.body.demoMode, true)
    const checkoutUrl = new URL(res.body.checkoutUrl)
    assert.equal(checkoutUrl.origin, 'https://medd.example.test')
    assert.equal(checkoutUrl.pathname, '/payment/demo')
    assert.equal(checkoutUrl.searchParams.get('paymentId'), createdPayment._id)
    assert.equal(fetchCalled, false)
    assert.equal(auditEntry.action, 'Demo payment initiated')
  } finally {
    Appointment.findOne = originals.appointmentFindOne
    Payment.findOne = originals.paymentFindOne
    Payment.create = originals.paymentCreate
    AuditLog.create = originals.auditCreate
    globalThis.fetch = originals.fetch
    if (originals.clientOrigin === undefined) delete process.env.CLIENT_ORIGIN
    else process.env.CLIENT_ORIGIN = originals.clientOrigin
  }
})

test('successful demo result marks payment paid and confirms the appointment', async () => {
  const originals = {
    paymentFindOne: Payment.findOne,
    paymentFindOneAndUpdate: Payment.findOneAndUpdate,
    paymentCreate: Payment.create,
    appointmentFindOne: Appointment.findOne,
    appointmentFindOneAndUpdate: Appointment.findOneAndUpdate,
    auditCreate: AuditLog.create,
  }
  const payment = {
    _id: '507f1f77bcf86cd799439013',
    appointment: '507f1f77bcf86cd799439012',
    patient: '507f1f77bcf86cd799439011',
    provider: 'demo',
    method: 'bkash',
    amount: 700,
    currency: 'BDT',
    status: 'Pending',
    merchantTransactionId: 'DEMO-123',
  }
  const appointment = {
    _id: payment.appointment,
    status: 'Pending',
  }
  const auditEntries = []
  Payment.findOne = () => createLeanResult(payment)
  Payment.findOneAndUpdate = async (_filter, update) => {
    Object.assign(payment, update.$set)
    return payment
  }
  Appointment.findOne = async () => appointment
  Appointment.findOneAndUpdate = async (_filter, update) => {
    Object.assign(appointment, update.$set)
    return appointment
  }
  AuditLog.create = async (entry) => {
    auditEntries.push(entry)
    return entry
  }

  try {
    const res = createResponse()
    await completeDemoPayment(
      {
        params: { id: payment._id },
        body: { outcome: 'success' },
        user: { _id: payment.patient },
      },
      res,
      (error) => { throw error },
    )

    assert.equal(res.statusCode, 200)
    assert.equal(payment.status, 'Paid')
    assert.equal(appointment.status, 'Confirmed')
    assert.equal(res.body.payment.status, 'Paid')
    assert.equal(res.body.appointment.status, 'Confirmed')
    assert.deepEqual(
      auditEntries.map((entry) => entry.action),
      ['Demo payment succeeded', 'Appointment confirmed after demo payment'],
    )
  } finally {
    Payment.findOne = originals.paymentFindOne
    Payment.findOneAndUpdate = originals.paymentFindOneAndUpdate
    Appointment.findOne = originals.appointmentFindOne
    Appointment.findOneAndUpdate = originals.appointmentFindOneAndUpdate
    AuditLog.create = originals.auditCreate
  }
})

test('failed demo result keeps the appointment pending and permits a later retry', async () => {
  const originals = {
    paymentFindOne: Payment.findOne,
    paymentFindOneAndUpdate: Payment.findOneAndUpdate,
    paymentCreate: Payment.create,
    appointmentFindOne: Appointment.findOne,
    appointmentFindOneAndUpdate: Appointment.findOneAndUpdate,
    auditCreate: AuditLog.create,
  }
  const payment = {
    _id: '507f1f77bcf86cd799439013',
    appointment: '507f1f77bcf86cd799439012',
    patient: '507f1f77bcf86cd799439011',
    provider: 'demo',
    method: 'card',
    amount: 700,
    currency: 'BDT',
    status: 'Pending',
    merchantTransactionId: 'DEMO-456',
  }
  const appointment = { _id: payment.appointment, status: 'Pending' }
  let retryPayment
  let appointmentUpdateAttempted = false
  Payment.findOne = (filter) =>
    createLeanResult(filter.provider === 'demo' ? payment : null)
  Payment.findOneAndUpdate = async (_filter, update) => {
    Object.assign(payment, update.$set)
    return payment
  }
  Payment.create = async (document) => {
    retryPayment = {
      ...document,
      _id: '507f1f77bcf86cd799439015',
    }
    return retryPayment
  }
  Appointment.findOne = async () => appointment
  Appointment.findOneAndUpdate = async () => {
    appointmentUpdateAttempted = true
    return null
  }
  AuditLog.create = async (entry) => entry

  try {
    const res = createResponse()
    await completeDemoPayment(
      {
        params: { id: payment._id },
        body: { outcome: 'failure' },
        user: { _id: payment.patient },
      },
      res,
      (error) => { throw error },
    )

    assert.equal(payment.status, 'Failed')
    assert.equal(appointment.status, 'Pending')
    assert.equal(appointmentUpdateAttempted, false)
    assert.equal(res.body.payment.status, 'Failed')

    const retryRes = createResponse()
    await initiatePayment(
      {
        body: { appointmentId: appointment._id, method: 'card', cardBrand: 'visa' },
        user: { _id: payment.patient },
      },
      retryRes,
      (error) => { throw error },
    )
    assert.equal(retryRes.statusCode, 201)
    assert.equal(retryPayment.status, 'Pending')
    assert.notEqual(retryPayment.merchantTransactionId, payment.merchantTransactionId)
  } finally {
    Payment.findOne = originals.paymentFindOne
    Payment.findOneAndUpdate = originals.paymentFindOneAndUpdate
    Payment.create = originals.paymentCreate
    Appointment.findOne = originals.appointmentFindOne
    Appointment.findOneAndUpdate = originals.appointmentFindOneAndUpdate
    AuditLog.create = originals.auditCreate
  }
})

test('only the owning patient can process a demo payment', async () => {
  const originals = {
    paymentFindOne: Payment.findOne,
    appointmentFindOne: Appointment.findOne,
  }
  let appointmentLookupAttempted = false
  Payment.findOne = (filter) => {
    assert.equal(filter.patient, '507f1f77bcf86cd799439014')
    return createLeanResult(null)
  }
  Appointment.findOne = async () => {
    appointmentLookupAttempted = true
    return null
  }

  try {
    const res = createResponse()
    await completeDemoPayment(
      {
        params: { id: '507f1f77bcf86cd799439013' },
        body: { outcome: 'success' },
        user: { _id: '507f1f77bcf86cd799439014' },
      },
      res,
      (error) => { throw error },
    )
    assert.equal(res.statusCode, 404)
    assert.equal(appointmentLookupAttempted, false)
  } finally {
    Payment.findOne = originals.paymentFindOne
    Appointment.findOne = originals.appointmentFindOne
  }
})

test('admin payment monitoring is behind authentication and Admin role authorization', () => {
  const adminRoute = paymentRoutes.stack.find(
    (layer) => layer.route?.path === '/admin' && layer.route.methods.get,
  )?.route
  assert.ok(adminRoute)
  assert.equal(adminRoute.stack.length, 3)
  assert.equal(adminRoute.stack[2].handle, getAdminPayments)

  const requireAdmin = adminRoute.stack[1].handle
  let allowed = false
  const res = createResponse()
  requireAdmin(
    { user: { role: 'Doctor' }, accountRole: 'Doctor' },
    res,
    () => { allowed = true },
  )
  assert.equal(res.statusCode, 403)
  assert.equal(allowed, false)

  requireAdmin(
    { user: { role: 'Admin' }, accountRole: 'Admin' },
    createResponse(),
    () => { allowed = true },
  )
  assert.equal(allowed, true)
})

test('admin payment monitoring returns populated records', async () => {
  const originalFind = Payment.find
  const expectedPayments = [{ _id: 'payment-record' }]
  const operations = []
  const query = {
    sort(value) {
      operations.push(['sort', value])
      return this
    },
    populate(value) {
      operations.push(['populate', value])
      return this
    },
    lean: async () => expectedPayments,
  }
  Payment.find = () => query

  try {
    const res = createResponse()
    await getAdminPayments({}, res, (error) => { throw error })
    assert.equal(res.body, expectedPayments)
    assert.equal(operations.filter(([operation]) => operation === 'populate').length, 2)
  } finally {
    Payment.find = originalFind
  }
})
