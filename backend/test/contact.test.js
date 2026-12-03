import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import test from 'node:test'
import ContactMessage from '../models/ContactMessage.js'
import { createContactMessage } from '../controllers/contactController.js'
import contactRoutes from '../routes/contactRoutes.js'

test('public contact endpoint stores normalized, validated messages', async () => {
  const originalCreate = ContactMessage.create
  let savedMessage
  ContactMessage.create = async (message) => {
    savedMessage = message
    return { _id: 'contact-message-1', ...message }
  }

  const app = express()
  app.use(express.json())
  app.use('/api/contact', contactRoutes)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const { port } = server.address()
    const response = await fetch(`http://127.0.0.1:${port}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: '  Samira Akter  ',
        email: '  SAMIRA@example.com ',
        subject: 'Appointment question',
        message: 'I would like help choosing a suitable appointment.',
      }),
    })

    assert.equal(response.status, 201)
    assert.deepEqual(await response.json(), {
      message: 'Your message was received successfully.',
    })
    assert.deepEqual(savedMessage, {
      fullName: 'Samira Akter',
      email: 'samira@example.com',
      subject: 'Appointment question',
      message: 'I would like help choosing a suitable appointment.',
    })
  } finally {
    ContactMessage.create = originalCreate
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
})

test('contact form validation rejects invalid fields before storage', async () => {
  const originalCreate = ContactMessage.create
  let stored = false
  let statusCode
  let responseBody
  ContactMessage.create = async () => {
    stored = true
  }

  try {
    await createContactMessage({
      body: {
        fullName: 'A',
        email: 'not-an-email',
        subject: 'Hi',
        message: 'Short',
      },
    }, {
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
      message: 'Provide a valid name, email, subject, and message.',
    })
    assert.equal(stored, false)
  } finally {
    ContactMessage.create = originalCreate
  }
})

test('contact storage failures are forwarded instead of returning success', async () => {
  const originalCreate = ContactMessage.create
  const storageError = new Error('Database unavailable')
  let forwardedError
  let responded = false
  ContactMessage.create = async () => {
    throw storageError
  }

  try {
    await createContactMessage({
      body: {
        fullName: 'Samira Akter',
        email: 'samira@example.com',
        subject: 'Appointment question',
        message: 'I would like help choosing an appointment.',
      },
    }, {
      status() {
        responded = true
        return this
      },
      json() {
        responded = true
      },
    }, (error) => {
      forwardedError = error
    })

    assert.equal(forwardedError, storageError)
    assert.equal(responded, false)
  } finally {
    ContactMessage.create = originalCreate
  }
})
