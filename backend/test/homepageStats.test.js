import assert from 'node:assert/strict'
import test from 'node:test'
import Appointment from '../models/Appointment.js'
import Admin from '../models/Admin.js'
import Doctor from '../models/Doctor.js'
import DoctorAccount from '../models/DoctorAccount.js'
import Patient from '../models/Patient.js'
import { getHomepageStats } from '../controllers/dashboardController.js'

test('homepage statistics count profiles and deduplicate registered users by email', async () => {
  const originals = {
    doctorCount: Doctor.countDocuments,
    patientCount: Patient.countDocuments,
    patientEmails: Patient.distinct,
    doctorEmails: DoctorAccount.distinct,
    adminEmails: Admin.distinct,
    completedCount: Appointment.countDocuments,
  }
  const response = {
    json(body) {
      this.body = body
    },
  }

  Doctor.countDocuments = async () => 12
  Patient.countDocuments = async () => 20
  Patient.distinct = async (field) => {
    assert.equal(field, 'email')
    return ['patient@example.com', 'shared@example.com']
  }
  DoctorAccount.distinct = async (field) => {
    assert.equal(field, 'email')
    return ['doctor@example.com', 'shared@example.com']
  }
  Admin.distinct = async (field) => {
    assert.equal(field, 'email')
    return ['admin@example.com', 'SHARED@example.com']
  }
  Appointment.countDocuments = async (query) => {
    assert.deepEqual(query, { status: 'Completed' })
    return 34
  }

  try {
    await getHomepageStats({}, response, (error) => {
      throw error
    })
    assert.deepEqual(response.body, {
      doctors: 12,
      patients: 20,
      users: 4,
      completedAppointments: 34,
    })
  } finally {
    Doctor.countDocuments = originals.doctorCount
    Patient.countDocuments = originals.patientCount
    Patient.distinct = originals.patientEmails
    DoctorAccount.distinct = originals.doctorEmails
    Admin.distinct = originals.adminEmails
    Appointment.countDocuments = originals.completedCount
  }
})
