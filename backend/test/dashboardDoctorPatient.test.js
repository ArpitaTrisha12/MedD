import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import Appointment from '../models/Appointment.js'
import Patient from '../models/Patient.js'
import { getDoctorPatientRecord } from '../controllers/dashboardController.js'

const originalAppointmentFindOne = Appointment.findOne
const originalAppointmentFind = Appointment.find
const originalPatientFindById = Patient.findById

afterEach(() => {
  Appointment.findOne = originalAppointmentFindOne
  Appointment.find = originalAppointmentFind
  Patient.findById = originalPatientFindById
})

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

test('doctor patient records are scoped to that doctor and patient', async () => {
  let relationshipFilter
  let patientIdFilter
  const patient = { _id: 'patient-1', fullName: 'Patient One' }

  Appointment.findOne = (filter) => {
    relationshipFilter = filter
    return {
      select: () => ({ lean: async () => ({ _id: 'appointment-1' }) }),
    }
  }
  Patient.findById = (id) => {
    patientIdFilter = id
    return {
      select: () => ({ lean: async () => patient }),
    }
  }

  const res = createResponse()
  await getDoctorPatientRecord(
    { user: { doctorId: 'doc1' }, params: { patientId: 'patient-1' } },
    res,
    (error) => { throw error },
  )

  assert.deepEqual(relationshipFilter, {
    patient: 'patient-1',
    doctor: 'doc1',
    status: { $ne: 'Cancelled' },
  })
  assert.equal(patientIdFilter, 'patient-1')
  assert.deepEqual(res.body, { patient })
})

test('doctor cannot retrieve a patient without a matching appointment', async () => {
  let patientLookupCalled = false
  Appointment.findOne = () => ({
    select: () => ({ lean: async () => null }),
  })
  Patient.findById = () => {
    patientLookupCalled = true
    throw new Error('Unrelated patient was queried.')
  }

  const res = createResponse()
  await getDoctorPatientRecord(
    { user: { doctorId: 'doc1' }, params: { patientId: 'patient-2' } },
    res,
    (error) => { throw error },
  )

  assert.equal(res.statusCode, 403)
  assert.equal(patientLookupCalled, false)
})
