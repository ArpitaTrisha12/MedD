import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import test from 'node:test'
import PaymentAdjustment, {
  calculateNetSettledAmount,
  isValidPaymentAdjustmentTransition,
} from '../models/PaymentAdjustment.js'
import Refund, {
  calculateRefundExposure,
  isValidRefundTransition,
} from '../models/Refund.js'

const objectId = () => new mongoose.Types.ObjectId()

test('Refund model validates manual refund entries and does not auto-build indexes', () => {
  const refund = new Refund({
    payment: objectId(),
    appointment: objectId(),
    patient: objectId(),
    amount: 125,
    refundMethod: 'bKash',
    externalReference: 'REF-123',
    idempotencyKey: 'refund-request-1',
    status: 'Completed',
    recordedBy: objectId(),
    completedBy: objectId(),
    completedAt: new Date('2026-12-01T00:00:00.000Z'),
  })

  assert.equal(refund.validateSync(), undefined)
  assert.equal(Refund.schema.options.autoIndex, false)
  assert.equal(Refund.schema.path('payment').options.ref, 'Payment')
  assert.equal(Refund.schema.path('recordedBy').options.ref, 'Admin')
  assert.equal(Refund.schema.path('amount').options.immutable, true)
  assert.equal(Refund.schema.path('completedAt').instance, 'Date')
})

test('Refund rejects non-positive amounts and unsupported completion states', () => {
  const refund = new Refund({
    payment: objectId(),
    appointment: objectId(),
    patient: objectId(),
    amount: 0,
    refundMethod: 'bKash',
    idempotencyKey: 'refund-request-2',
    status: 'Paid',
    recordedBy: objectId(),
  })

  const validationError = refund.validateSync()
  assert.ok(validationError.errors.amount)
  assert.ok(validationError.errors.status)
})

test('Completed refunds require Admin completion identity and timestamp', async () => {
  const refund = new Refund({
    payment: objectId(),
    appointment: objectId(),
    patient: objectId(),
    amount: 125,
    refundMethod: 'bKash',
    idempotencyKey: 'refund-request-3',
    status: 'Completed',
    recordedBy: objectId(),
  })

  await assert.rejects(refund.validate(), (validationError) => {
    assert.ok(validationError.errors.completedBy)
    assert.ok(validationError.errors.completedAt)
    return true
  })
})

test('Refund indexes declare idempotency and external-reference uniqueness', () => {
  const indexes = Refund.schema.indexes()
  assert.ok(indexes.some(([, options]) => options.name === 'refund_idempotency_key_unique'))
  assert.ok(indexes.some(([, options]) => options.name === 'refund_external_reference_unique'))
})

test('Refund state transitions preserve completed history', async () => {
  assert.equal(isValidRefundTransition('Reserved', 'Completed'), true)
  assert.equal(isValidRefundTransition('Reserved', 'Released'), true)
  assert.equal(isValidRefundTransition('Completed', 'Reserved'), false)

  const refund = new Refund({
    payment: objectId(),
    appointment: objectId(),
    patient: objectId(),
    amount: 125,
    refundMethod: 'bKash',
    idempotencyKey: 'refund-request-transition',
    status: 'Completed',
    recordedBy: objectId(),
    completedBy: objectId(),
    completedAt: new Date(),
  })
  refund.isNew = false
  refund.$locals.persistedStatus = 'Completed'
  refund.status = 'Reserved'
  refund.completedBy = null
  refund.completedAt = null

  await assert.rejects(refund.validate(), (validationError) => {
    assert.ok(validationError.errors.status)
    return true
  })
})

test('Refund exposure includes Reserved and Completed amounts but excludes Released amounts', () => {
  assert.equal(
    calculateRefundExposure(
      [
        { amount: 250, status: 'Reserved' },
        { amount: 300, status: 'Completed' },
        { amount: 500, status: 'Released' },
      ],
      450,
      'Reserved',
    ),
    1000,
  )
})

test('Refund writes require an active transaction', async () => {
  const refund = new Refund({
    payment: objectId(),
    appointment: objectId(),
    patient: objectId(),
    amount: 125,
    refundMethod: 'bKash',
    idempotencyKey: 'refund-request-transaction',
    recordedBy: objectId(),
  })

  await assert.rejects(refund.save(), /active MongoDB transaction/)
})

const createAdjustment = (overrides = {}) => new PaymentAdjustment({
  appointment: objectId(),
  patient: objectId(),
  originalAppointmentDate: '2027-01-10',
  originalAppointmentTime: '10:00',
  newAppointmentDate: '2027-01-17',
  newAppointmentTime: '11:00',
  originalAppointmentFee: 1000,
  newAppointmentFee: 700,
  pricingCalculation: { fee: 700, discountApplied: true },
  netSettledAmount: 1000,
  adjustmentAmount: 300,
  adjustmentType: 'Credit',
  status: 'Pending',
  relatedOriginalPayments: [objectId()],
  rescheduleRequestId: 'reschedule-request-1',
  createdBy: objectId(),
  ...overrides,
})

test('PaymentAdjustment captures immutable reschedule and pricing snapshots', async () => {
  const adjustment = new PaymentAdjustment({
    appointment: objectId(),
    patient: objectId(),
    originalAppointmentDate: '2027-01-10',
    originalAppointmentTime: '10:00',
    newAppointmentDate: '2027-01-17',
    newAppointmentTime: '11:00',
    originalAppointmentFee: 1000,
    newAppointmentFee: 700,
    pricingCalculation: { fee: 700, discountApplied: true },
    netSettledAmount: 1000,
    adjustmentAmount: 300,
    adjustmentType: 'Credit',
    status: 'Pending',
    relatedOriginalPayments: [objectId()],
    rescheduleRequestId: 'reschedule-request-1',
    createdBy: objectId(),
  })

  await adjustment.validate()
  assert.equal(PaymentAdjustment.schema.options.autoIndex, false)
  assert.equal(PaymentAdjustment.schema.path('relatedOriginalPayments').$embeddedSchemaType.options.ref, 'Payment')
  assert.equal(PaymentAdjustment.schema.path('relatedAdditionalPayment').options.ref, 'Payment')
  assert.equal(PaymentAdjustment.schema.path('relatedRefunds').$embeddedSchemaType.options.ref, 'Refund')
  assert.equal(PaymentAdjustment.schema.path('originalAppointmentFee').options.immutable, true)
  assert.equal(PaymentAdjustment.schema.path('pricingCalculation').options.immutable, true)
})

test('PaymentAdjustment validates its type, amount and initial status against the balance', async () => {
  const mismatch = createAdjustment({
    newAppointmentFee: 1200,
    pricingCalculation: { fee: 1200, discountApplied: false },
    adjustmentAmount: 200,
    adjustmentType: 'Credit',
  })

  await assert.rejects(mismatch.validate(), (validationError) => {
    assert.ok(validationError.errors.adjustmentType)
    return true
  })

  const wrongInitialStatus = createAdjustment({ status: 'Refunded' })
  await assert.rejects(wrongInitialStatus.validate(), (validationError) => {
    assert.ok(validationError.errors.status)
    return true
  })

  const openAdjustmentIndex = PaymentAdjustment.schema.indexes().find(
    ([, options]) => options.name === 'appointment_one_pending_payment_adjustment',
  )
  assert.deepEqual(openAdjustmentIndex[1].partialFilterExpression, { status: 'Pending' })
  assert.ok(PaymentAdjustment.schema.indexes().some(
    ([, options]) => options.name === 'payment_adjustment_request_id_unique',
  ))
  assert.ok(PaymentAdjustment.schema.indexes().some(
    ([, options]) => options.name === 'payment_adjustment_additional_payment_unique',
  ))
})

test('PaymentAdjustment state machine permits only specified transitions', () => {
  assert.equal(isValidPaymentAdjustmentTransition('Additional Due', 'Pending', 'Paid'), true)
  assert.equal(isValidPaymentAdjustmentTransition('Additional Due', 'Paid', 'Pending'), false)
  assert.equal(isValidPaymentAdjustmentTransition('Additional Due', 'Pending', 'Refunded'), false)
  assert.equal(isValidPaymentAdjustmentTransition('Credit', 'Pending', 'Refunded'), true)
  assert.equal(isValidPaymentAdjustmentTransition('Credit', 'Pending', 'Paid'), false)
  assert.equal(isValidPaymentAdjustmentTransition('Credit', 'Refunded', 'Cancelled'), false)
  assert.equal(isValidPaymentAdjustmentTransition('None', 'Settled', 'Pending'), false)
})

test('PaymentAdjustment writes require an active transaction', async () => {
  await assert.rejects(createAdjustment().save(), /active MongoDB transaction/)
})

test('PaymentAdjustment requires references before recording completed financial states', async () => {
  const paidWithoutPayment = createAdjustment({
    newAppointmentFee: 1200,
    pricingCalculation: { fee: 1200, discountApplied: false },
    netSettledAmount: 1000,
    adjustmentAmount: 200,
    adjustmentType: 'Additional Due',
    status: 'Paid',
    relatedAdditionalPayment: null,
  })
  await assert.rejects(paidWithoutPayment.validate(), (validationError) => {
    assert.ok(validationError.errors.relatedAdditionalPayment)
    return true
  })

  const refundedWithoutReferences = createAdjustment({
    adjustmentType: 'Credit',
    status: 'Refunded',
    relatedRefunds: [],
  })
  await assert.rejects(refundedWithoutReferences.validate(), (validationError) => {
    assert.ok(validationError.errors.relatedRefunds)
    return true
  })
})

test('PaymentAdjustment requires a reason to cancel a Credit', async () => {
  const cancelledCredit = createAdjustment({
    status: 'Cancelled',
    cancellationReason: '',
  })
  await assert.rejects(cancelledCredit.validate(), (validationError) => {
    assert.ok(validationError.errors.cancellationReason)
    return true
  })
})

test('Net settled amount excludes Demo payments and subtracts completed refunds', () => {
  const demoPaymentId = objectId()
  const realPaymentId = objectId()
  const payments = [
    { _id: demoPaymentId, provider: 'demo', status: 'Paid', amount: 1000 },
    { _id: realPaymentId, provider: 'manual', status: 'Paid', amount: 800 },
    { _id: objectId(), provider: 'manual', status: 'Pending', amount: 200 },
  ]
  const refunds = [
    { payment: realPaymentId, status: 'Completed', amount: 125 },
    { payment: realPaymentId, status: 'Reserved', amount: 75 },
    { payment: demoPaymentId, status: 'Completed', amount: 1000 },
  ]

  assert.equal(calculateNetSettledAmount(payments, refunds), 675)
})
