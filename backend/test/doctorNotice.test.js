import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import Doctor from '../models/Doctor.js'
import DoctorNotice from '../models/DoctorNotice.js'
import { getDoctorById, updateDoctor } from '../controllers/doctorController.js'
import doctorNoticeRoutes from '../routes/doctorNoticeRoutes.js'
import { requireAuth } from '../middleware/authMiddleware.js'

const originalDoctorFindById = Doctor.findById
const originalNoticeFindOne = DoctorNotice.findOne

after(() => {
  Doctor.findById = originalDoctorFindById
  DoctorNotice.findOne = originalNoticeFindOne
})

test('doctor notices default to unpublished and preserve doctor-specific details', () => {
  const notice = new DoctorNotice({
    doctorId: 'doc1',
    title: 'Temporary Leave Notice',
    reason: 'Temporary leave',
    returnDate: '2026-12-21',
  })

  assert.equal(notice.published, false)
  assert.equal(notice.doctorId, 'doc1')
  assert.equal(notice.returnDate, '2026-12-21')
})

test('doctor notice schema rejects missing required details', async () => {
  const notice = new DoctorNotice({ doctorId: 'doc1' })
  await assert.rejects(notice.validate(), (error) => {
    assert.ok(error.errors.title)
    assert.ok(error.errors.reason)
    assert.ok(error.errors.returnDate)
    return true
  })
})

test('doctor profile returns an unpublished notice only to its doctor or an admin', async () => {
  const doctor = { _id: 'doc2', name: 'Dr. Nusrat Jahan' }
  const unpublishedNotice = {
    title: 'Medical Conference Notice',
    reason: 'Went for medical conference',
    returnDate: '2027-01-15',
    published: false,
  }
  let noticeFilter
  Doctor.findById = () => ({
    select: () => ({ lean: async () => doctor }),
  })
  DoctorNotice.findOne = (filter) => {
    noticeFilter = filter
    return {
      select: () => ({ lean: async () => unpublishedNotice }),
    }
  }

  const ownDoctorResponse = { json(body) { this.body = body } }
  await getDoctorById(
    {
      params: { id: 'doc2' },
      accountRole: 'Doctor',
      user: { doctorId: 'doc2' },
    },
    ownDoctorResponse,
    (error) => { throw error },
  )
  assert.deepEqual(noticeFilter, { doctorId: 'doc2' })
  assert.equal(ownDoctorResponse.body.notice.published, false)

  const patientResponse = { json(body) { this.body = body } }
  await getDoctorById(
    {
      params: { id: 'doc2' },
      accountRole: 'Patient',
      user: { _id: 'patient-1' },
    },
    patientResponse,
    (error) => { throw error },
  )
  assert.deepEqual(noticeFilter, { doctorId: 'doc2', published: true })
})

test('every doctor notice management route requires Admin authorization', () => {
  const routes = doctorNoticeRoutes.stack.filter((layer) => layer.route)
  assert.equal(routes.length, 6)

  for (const layer of routes) {
    const handlers = layer.route.stack.map((item) => item.handle)
    assert.equal(handlers[0], requireAuth)

    for (const role of ['Doctor', 'Patient']) {
      let continued = false
      const response = {
        statusCode: 200,
        status(statusCode) {
          this.statusCode = statusCode
          return this
        },
        json(body) {
          this.body = body
          return this
        },
      }

      handlers[1]({ user: { role } }, response, () => { continued = true })
      assert.equal(response.statusCode, 403)
      assert.equal(continued, false)
    }

    let adminContinued = false
    handlers[1]({ user: { role: 'Admin' } }, {
      status(statusCode) {
        this.statusCode = statusCode
        return this
      },
      json(body) {
        this.body = body
      },
    }, () => { adminContinued = true })
    assert.equal(adminContinued, true)
  }
})

test('doctors cannot modify legacy doctor-unavailability fields through the profile API', async () => {
  const originalFindByIdAndUpdate = Doctor.findByIdAndUpdate
  let updateAttempted = false
  Doctor.findByIdAndUpdate = () => {
    updateAttempted = true
    throw new Error('Doctor update should be rejected before persistence.')
  }

  const response = {
    statusCode: 200,
    status(statusCode) {
      this.statusCode = statusCode
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }

  try {
    await updateDoctor(
      {
        accountRole: 'Doctor',
        user: { doctorId: 'doc2' },
        params: { id: 'doc2' },
        body: {
          temporaryUnavailability: {
            startDate: '2027-01-10',
            endDate: '2027-01-14',
            returnDate: '2027-01-15',
            reason: 'Went for medical conference',
          },
        },
      },
      response,
      (error) => { throw error },
    )

    assert.equal(response.statusCode, 403)
    assert.match(response.body.message, /Only an Admin/i)
    assert.equal(updateAttempted, false)
  } finally {
    Doctor.findByIdAndUpdate = originalFindByIdAndUpdate
  }
})
