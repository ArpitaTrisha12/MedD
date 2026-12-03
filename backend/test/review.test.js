import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import test from 'node:test'
import AuditLog from '../models/AuditLog.js'
import Doctor from '../models/Doctor.js'
import Review from '../models/Review.js'
import {
  createReview,
  getDoctorReviews,
  getReviews,
  getReviewRatings,
} from '../controllers/reviewController.js'
import reviewRoutes from '../routes/reviewRoutes.js'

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

test('doctor reviews are linked to an existing doctor and returned with that doctor id', async () => {
  const originalExists = Doctor.exists
  const originalCreate = Review.create
  const originalAuditCreate = AuditLog.create
  let savedReview

  Doctor.exists = async (filter) => {
    assert.deepEqual(filter, { _id: 'doctor-1' })
    return { _id: 'doctor-1' }
  }
  Review.create = async (review) => {
    savedReview = { _id: 'review-1', ...review }
    return savedReview
  }
  AuditLog.create = async () => ({})

  try {
    const response = createResponse()
    await createReview({
      body: {
        name: 'Amina Rahman',
        rating: 5,
        message: 'Excellent care.',
        doctorId: 'doctor-1',
      },
      user: { _id: 'patient-1', email: 'amina@example.com' },
    }, response, (error) => {
      throw error
    })

    assert.equal(response.statusCode, 201)
    assert.equal(savedReview.doctor, 'doctor-1')
    assert.equal(response.body.doctorId, 'doctor-1')
  } finally {
    Doctor.exists = originalExists
    Review.create = originalCreate
    AuditLog.create = originalAuditCreate
  }
})

test('doctor reviews reject missing or unknown doctor ids', async () => {
  const originalExists = Doctor.exists
  const originalCreate = Review.create
  let createCalled = false
  Doctor.exists = async () => null
  Review.create = async () => {
    createCalled = true
  }

  try {
    const invalidResponse = createResponse()
    await createReview({
      body: { name: 'Amina Rahman', rating: 5, message: 'Excellent care.' },
      user: { _id: 'patient-1', email: 'amina@example.com' },
    }, invalidResponse, (error) => {
      throw error
    })
    assert.equal(invalidResponse.statusCode, 400)

    const unknownDoctorResponse = createResponse()
    await createReview({
      body: {
        name: 'Amina Rahman',
        rating: 5,
        message: 'Excellent care.',
        doctorId: 'missing-doctor',
      },
      user: { _id: 'patient-1', email: 'amina@example.com' },
    }, unknownDoctorResponse, (error) => {
      throw error
    })
    assert.equal(unknownDoctorResponse.statusCode, 404)
    assert.equal(createCalled, false)
  } finally {
    Doctor.exists = originalExists
    Review.create = originalCreate
  }
})

test('admin review listing exposes doctor ids without exposing reviewer email', async () => {
  const originalFind = Review.find
  let selectedFields
  Review.find = () => ({
    sort() {
      return this
    },
    select(fields) {
      selectedFields = fields
      return this
    },
    lean: async () => [{
      _id: 'review-1',
      doctor: 'doctor-1',
      name: 'Amina Rahman',
      rating: 5,
      message: 'Excellent care.',
    }],
  })

  try {
    const response = createResponse()
    await getReviews({}, response, (error) => {
      throw error
    })
    assert.equal(selectedFields.includes('doctor'), true)
    assert.equal(selectedFields.includes('email'), false)
    assert.equal(selectedFields.includes('patient'), false)
    assert.equal(response.body[0].doctorId, 'doctor-1')
    assert.equal('doctor' in response.body[0], false)
  } finally {
    Review.find = originalFind
  }
})

test('public ratings contain only anonymous per-doctor aggregates', async () => {
  const originalAggregate = Review.aggregate
  let pipeline
  Review.aggregate = async (aggregationPipeline) => {
    pipeline = aggregationPipeline
    return [{ doctorId: 'doctor-1', rating: 4.5, reviewCount: 2 }]
  }

  try {
    const response = createResponse()
    await getReviewRatings({}, response, (error) => {
      throw error
    })

    assert.deepEqual(pipeline[1].$group, {
      _id: '$doctor',
      totalRating: { $sum: '$rating' },
      reviewCount: { $sum: 1 },
    })
    assert.deepEqual(response.body, [{
      doctorId: 'doctor-1',
      rating: 4.5,
      reviewCount: 2,
    }])
    assert.equal(JSON.stringify(response.body).includes('name'), false)
    assert.equal(JSON.stringify(response.body).includes('message'), false)
  } finally {
    Review.aggregate = originalAggregate
  }
})

test('patient review listing is limited to the requested doctor', async () => {
  const originalExists = Doctor.exists
  const originalFind = Review.find
  let reviewFilter
  let selectedFields
  Doctor.exists = async () => ({ _id: 'doctor-1' })
  Review.find = (filter) => {
    reviewFilter = filter
    return {
      sort() {
        return this
      },
      select(fields) {
        selectedFields = fields
        return this
      },
      lean: async () => [{
        _id: 'review-1',
        name: 'Amina Rahman',
        rating: 5,
        message: 'Excellent care.',
      }],
    }
  }

  try {
    const response = createResponse()
    await getDoctorReviews({ params: { doctorId: 'doctor-1' } }, response, (error) => {
      throw error
    })
    assert.deepEqual(reviewFilter, { doctor: 'doctor-1' })
    assert.equal(selectedFields.includes('email'), false)
    assert.equal(selectedFields.includes('patient'), false)
    assert.equal(response.body[0].name, 'Amina Rahman')
  } finally {
    Doctor.exists = originalExists
    Review.find = originalFind
  }
})

test('review details require patient authentication while ratings remain public', async () => {
  const originalAggregate = Review.aggregate
  Review.aggregate = async () => []

  const app = express()
  app.use('/api/reviews', reviewRoutes)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const { port } = server.address()
    const [ratingsResponse, listResponse, doctorResponse] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/reviews/ratings`),
      fetch(`http://127.0.0.1:${port}/api/reviews`),
      fetch(`http://127.0.0.1:${port}/api/reviews/doctor/doctor-1`),
    ])

    assert.equal(ratingsResponse.status, 200)
    assert.deepEqual(await ratingsResponse.json(), [])
    for (const response of [listResponse, doctorResponse]) {
      assert.equal(response.status, 401)
      assert.deepEqual(await response.json(), {
        message: 'Authentication is required.',
      })
    }
  } finally {
    Review.aggregate = originalAggregate
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
})
