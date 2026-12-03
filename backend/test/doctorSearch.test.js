import assert from 'node:assert/strict'
import test from 'node:test'
import Doctor from '../models/Doctor.js'
import { searchDoctors } from '../controllers/doctorController.js'

test('doctor search matches name, speciality, and division using escaped query text', async () => {
  const originalFind = Doctor.find
  const expectedDoctors = [{ _id: 'doctor-1', name: 'Dr. Care' }]
  let searchFilter
  let selectedFields
  let resultLimit

  Doctor.find = (filter) => {
    searchFilter = filter
    return {
      select(fields) {
        selectedFields = fields
        return this
      },
      sort() {
        return this
      },
      limit(limit) {
        resultLimit = limit
        return this
      },
      lean: async () => expectedDoctors,
    }
  }

  try {
    let responseBody
    await searchDoctors({ query: { q: 'A.*' } }, {
      json(body) {
        responseBody = body
      },
    }, (error) => {
      throw error
    })

    assert.deepEqual(searchFilter, {
      $or: [
        { name: { $regex: 'A\\.\\*', $options: 'i' } },
        { speciality: { $regex: 'A\\.\\*', $options: 'i' } },
        { division: { $regex: 'A\\.\\*', $options: 'i' } },
      ],
    })
    assert.equal(selectedFields, '_id name image speciality division')
    assert.equal(resultLimit, 8)
    assert.deepEqual(responseBody, expectedDoctors)
  } finally {
    Doctor.find = originalFind
  }
})

test('doctor search rejects query text outside the supported length', async () => {
  const originalFind = Doctor.find
  let statusCode
  let responseBody

  Doctor.find = () => {
    throw new Error('The database should not be queried for invalid text.')
  }

  try {
    await searchDoctors({ query: { q: '.' } }, {
      status(code) {
        statusCode = code
        return this
      },
      json(body) {
        responseBody = body
      },
    }, (error) => {
      throw error
    })

    assert.equal(statusCode, 400)
    assert.deepEqual(responseBody, {
      message: 'Search text must contain between 2 and 80 characters.',
    })
  } finally {
    Doctor.find = originalFind
  }
})
