import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { after, before, test } from 'node:test'
import app from '../app.js'
import Admin from '../models/Admin.js'
import Doctor from '../models/Doctor.js'
import DoctorAccount from '../models/DoctorAccount.js'
import Patient from '../models/Patient.js'

const originalJwtSecret = process.env.JWT_SECRET
process.env.JWT_SECRET = 'auth-login-test-secret-with-at-least-32-characters'

const testPassword = 'temporary-test-password'
const accounts = new Map()
const originalDoctorFindById = Doctor.findById
const roleModels = new Map([
  ['Patient', Patient],
  ['Doctor', DoctorAccount],
  ['Admin', Admin],
])
let server
let baseUrl

before(async () => {
  for (const [role, Model] of roleModels) {
    accounts.set(role, {
      _id: new mongoose.Types.ObjectId(),
      fullName: `${role} Test Account`,
      email: `${role.toLowerCase()}@example.test`,
      passwordHash: await bcrypt.hash(testPassword, 4),
      isActive: true,
      ...(role === 'Doctor' && {
        doctorId: 'doctor-profile-test',
        image: 'unrelated-account-image.png',
      }),
    })

    Model.findOne = (filter) => ({
      select: async (selection) => {
        assert.deepEqual(filter, { email: accounts.get(role).email })
        assert.equal(selection, '+passwordHash')
        return accounts.get(role)
      },
    })
    Model.findById = (id) => ({
      lean: async () => (String(id) === String(accounts.get(role)._id)
        ? { ...accounts.get(role) }
        : null),
    })
  }

  Doctor.findById = (id) => ({
    select(selection) {
      assert.equal(String(id), 'doctor-profile-test')
      assert.equal(selection, 'image')
      return this
    },
    lean: async () => ({ _id: 'doctor-profile-test', image: '/src/assets/doc1.png' }),
  })

  server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }

  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET
  } else {
    process.env.JWT_SECRET = originalJwtSecret
  }
  Doctor.findById = originalDoctorFindById
})

for (const [role, path] of [
  ['Patient', '/api/auth/patient/login'],
  ['Doctor', '/api/auth/doctor/login'],
  ['Admin', '/api/auth/admin/login'],
]) {
  test(`${role} login uses its role collection and establishes an authenticated session`, async () => {
    const account = accounts.get(role)
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: ` ${account.email.toUpperCase()} `,
        password: testPassword,
      }),
    })
    const payload = await response.json()
    const cookie = response.headers.get('set-cookie')?.split(';', 1)[0]

    assert.equal(response.status, 200)
    assert.equal(payload.user.role, role)
    assert.equal(payload.user.email, account.email)
    if (role === 'Doctor') {
      assert.equal(payload.user.image, '/src/assets/doc1.png')
    }
    assert.ok(cookie)

    const currentUserResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { cookie },
    })
    const currentUserPayload = await currentUserResponse.json()
    assert.equal(currentUserResponse.status, 200)
    assert.equal(currentUserPayload.user.role, role)
    assert.equal(currentUserPayload.user.id, String(account._id))
    if (role === 'Doctor') {
      assert.equal(currentUserPayload.user.image, '/src/assets/doc1.png')
    }

    const profileResponse = await fetch(`${baseUrl}/api/auth/profile`, {
      headers: { cookie },
    })
    const profilePayload = await profileResponse.json()
    assert.equal(profileResponse.status, 200)
    if (role === 'Doctor') {
      assert.equal(profilePayload.user.image, '/src/assets/doc1.png')
    }
  })
}

test('login reports missing accounts and suggests checking the selected type', async () => {
  Patient.findOne = () => ({
    select: async () => null,
  })

  const response = await fetch(`${baseUrl}/api/auth/patient/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'missing@example.test', password: testPassword }),
  })
  const payload = await response.json()

  assert.equal(response.status, 401)
  assert.match(payload.message, /No Patient account was found/)
  assert.match(payload.message, /correct account type/)
})

test('login distinguishes inactive accounts and incorrect passwords', async () => {
  const account = accounts.get('Doctor')

  DoctorAccount.findOne = () => ({
    select: async () => ({ ...account, isActive: false }),
  })
  const inactiveResponse = await fetch(`${baseUrl}/api/auth/doctor/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: testPassword }),
  })
  const inactivePayload = await inactiveResponse.json()
  assert.equal(inactiveResponse.status, 403)
  assert.match(inactivePayload.message, /account is inactive/i)

  DoctorAccount.findOne = () => ({
    select: async () => account,
  })
  const passwordResponse = await fetch(`${baseUrl}/api/auth/doctor/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: 'wrong-password' }),
  })
  const passwordPayload = await passwordResponse.json()
  assert.equal(passwordResponse.status, 401)
  assert.equal(passwordPayload.message, 'Incorrect password.')
})
