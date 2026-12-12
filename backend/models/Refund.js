import mongoose from 'mongoose'

const allowedStatusTransitions = {
  Reserved: ['Completed', 'Released'],
  Completed: [],
  Released: [],
}

export const isValidRefundTransition = (from, to) =>
  Boolean(allowedStatusTransitions[from]?.includes(to))

const roundCurrency = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100

export const calculateRefundExposure = (refunds, currentAmount, currentStatus) => {
  const existingExposure = refunds
    .filter((refund) => ['Reserved', 'Completed'].includes(refund.status))
    .reduce((total, refund) => total + Number(refund.amount), 0)
  const currentExposure = ['Reserved', 'Completed'].includes(currentStatus)
    ? Number(currentAmount)
    : 0

  return roundCurrency(existingExposure + currentExposure)
}

const failValidation = (document, path, message) => {
  document.invalidate(path, message)
  throw new mongoose.Error.ValidationError(document)
}

const refundSchema = new mongoose.Schema(
  {
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      immutable: true,
    },
    appointment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
      index: true,
      immutable: true,
    },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
      immutable: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
      max: 500000,
      immutable: true,
    },
    currency: {
      type: String,
      enum: ['BDT'],
      default: 'BDT',
      required: true,
      immutable: true,
    },
    refundMethod: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
      immutable: true,
    },
    externalReference: {
      type: String,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
      immutable: true,
    },
    status: {
      type: String,
      enum: ['Reserved', 'Completed', 'Released'],
      default: 'Reserved',
      required: true,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
      immutable: true,
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    autoIndex: false,
  },
)

refundSchema.pre('validate', function validateCompletionDetails() {
  if (!this.isNew && this.isModified('status') &&
      !isValidRefundTransition(this.$locals.persistedStatus, this.status)) {
    this.invalidate('status', 'This refund status transition is not allowed.')
  }

  if (this.status === 'Completed') {
    if (!this.completedBy) {
      this.invalidate('completedBy', 'A completed refund requires an Admin confirmer.')
    }
    if (!this.completedAt) {
      this.invalidate('completedAt', 'A completed refund requires a completion timestamp.')
    }
  } else if (this.completedBy || this.completedAt) {
    this.invalidate('status', 'Refund completion details require Completed status.')
  }

  if (!this.isNew && this.$locals.persistedStatus === 'Completed' &&
      (this.isModified('completedBy') || this.isModified('completedAt'))) {
    this.invalidate('status', 'Completed refund history cannot be changed.')
  }
})

refundSchema.post('init', function rememberPersistedStatus(document) {
  document.$locals.persistedStatus = document.status
})

refundSchema.post('save', function rememberSavedStatus(document) {
  document.$locals.persistedStatus = document.status
})

refundSchema.pre('save', function requireTransactionalRefundWrite() {
  if (this.isNew || this.isModified('status')) {
    const session = this.$session()
    if (!session?.inTransaction()) {
      throw new Error('Refund writes and status transitions require an active MongoDB transaction.')
    }
  }
})

refundSchema.pre('save', async function validateRefundPaymentAndExposure() {
  if (!this.isNew && !this.isModified('status')) return

  const session = this.$session()
  const Payment = mongoose.model('Payment')
  const payment = await Payment.findOne({
    _id: this.payment,
    appointment: this.appointment,
    patient: this.patient,
    status: 'Paid',
    provider: { $ne: 'demo' },
    currency: this.currency,
  })
    .session(session)
    .select('_id amount')
    .lean()
  if (!payment) {
    failValidation(
      this,
      'payment',
      'Refunds require a settled non-Demo payment for the same appointment and patient.',
    )
  }

  const existingRefunds = await mongoose.model('Refund').find({
    payment: this.payment,
    status: { $in: ['Reserved', 'Completed'] },
    _id: { $ne: this._id },
  })
    .session(session)
    .select('amount status')
    .lean()
  const exposure = calculateRefundExposure(existingRefunds, this.amount, this.status)
  if (exposure > roundCurrency(payment.amount)) {
    failValidation(
      this,
      'amount',
      'Reserved and completed refunds cannot exceed the settled payment amount.',
    )
  }

  if (this.isNew) {
    const duplicateIdempotencyKey = await mongoose.model('Refund').findOne({
      idempotencyKey: this.idempotencyKey,
    })
      .session(session)
      .select('_id')
      .lean()
    if (duplicateIdempotencyKey) {
      failValidation(this, 'idempotencyKey', 'This refund request has already been recorded.')
    }

    if (this.externalReference) {
      const duplicateExternalReference = await mongoose.model('Refund').findOne({
        refundMethod: this.refundMethod,
        externalReference: this.externalReference,
      })
        .session(session)
        .select('_id')
        .lean()
      if (duplicateExternalReference) {
        failValidation(
          this,
          'externalReference',
          'This external refund reference has already been recorded.',
        )
      }
    }
  }
})

refundSchema.pre('deleteOne', { document: true, query: false }, function preventDocumentDelete() {
  throw new Error('Refund records cannot be deleted.')
})

for (const operation of [
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
  'replaceOne',
  'findOneAndReplace',
]) {
  refundSchema.pre(operation, function preventRefundHistoryMutation() {
    throw new Error('Refund records cannot be deleted or replaced.')
  })
}

for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) {
  refundSchema.pre(operation, function preventUnvalidatedRefundUpdate() {
    throw new Error('Refunds must be changed through validated document saves.')
  })
}

refundSchema.index(
  { idempotencyKey: 1 },
  { unique: true, name: 'refund_idempotency_key_unique' },
)
refundSchema.index(
  { refundMethod: 1, externalReference: 1 },
  {
    unique: true,
    partialFilterExpression: { externalReference: { $type: 'string' } },
    name: 'refund_external_reference_unique',
  },
)
refundSchema.index({ payment: 1, createdAt: -1 })
refundSchema.index(
  { payment: 1, status: 1 },
  { name: 'refund_payment_status' },
)

const Refund = mongoose.model('Refund', refundSchema)

export default Refund
