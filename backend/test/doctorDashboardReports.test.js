import assert from 'node:assert/strict'
import test from 'node:test'
import Appointment from '../models/Appointment.js'
import HealthReport from '../models/HealthReport.js'
import Payment from '../models/Payment.js'
import { getDashboard } from '../controllers/dashboardController.js'

const createResponse = () => ({
  body: null,
  json(body) {
    this.body = body
    return this
  },
})

test('doctor dashboard separates unread reports and completed visited patients', async () => {
  const originals = {
    appointmentFind: Appointment.find,
    paymentFind: Payment.find,
    reportCount: HealthReport.countDocuments,
    reportFind: HealthReport.find,
  }

  const appointments = [
    {
      _id: 'appointment-completed',
      patient: { _id: 'patient-1', fullName: 'Completed Patient', email: 'completed@example.com' },
      appointmentDate: '2026-12-07',
      appointmentTime: '10:00',
      status: 'Completed',
    },
    {
      _id: 'appointment-pending',
      patient: { _id: 'patient-2', fullName: 'Pending Patient', email: 'pending@example.com' },
      appointmentDate: '2026-12-08',
      appointmentTime: '11:00',
      status: 'Pending',
    },
  ]

  Appointment.find = (filter) => {
    assert.deepEqual(filter, { doctor: 'doctor-1' })
    return {
      populate() {
        return this
      },
      sort() {
        return this
      },
      lean: async () => appointments,
    }
  }
  Payment.find = () => ({
    select() {
      return this
    },
    lean: async () => [],
  })
  HealthReport.countDocuments = async (filter) => {
    assert.deepEqual(filter, {
      patient: { $in: ['patient-1', 'patient-2'] },
      seenBy: { $nin: ['doctor-1'] },
    })
    return 2
  }
  HealthReport.find = () => ({
    populate() {
      return this
    },
    sort() {
      return this
    },
    lean: async () => [
      {
        _id: 'report-1',
        patient: { _id: 'patient-1', fullName: 'Completed Patient' },
        title: 'Blood Report',
        reportType: 'Blood Test',
        reportDate: '2026-12-07',
        seenBy: [],
      },
      {
        _id: 'report-2',
        patient: { _id: 'patient-1', fullName: 'Completed Patient' },
        title: 'ECG Report',
        reportType: 'ECG',
        reportDate: '2026-12-06',
        seenBy: ['doctor-1'],
      },
    ],
  })

  try {
    const res = createResponse()
    await getDashboard(
      { accountRole: 'Doctor', user: { doctorId: 'doctor-1' } },
      res,
      (error) => { throw error },
    )

    assert.equal(res.body.summary.reports, 2)
    assert.equal(res.body.summary.visitedPatients, 1)
    assert.deepEqual(
      res.body.visitedPatientRecords.map((record) => record.patient.fullName),
      ['Completed Patient'],
    )
    assert.deepEqual(
      res.body.healthReports.map((report) => report.status),
      ['Unread', 'Seen'],
    )
  } finally {
    Appointment.find = originals.appointmentFind
    Payment.find = originals.paymentFind
    HealthReport.countDocuments = originals.reportCount
    HealthReport.find = originals.reportFind
  }
})
