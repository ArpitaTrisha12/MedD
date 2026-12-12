import mongoose from 'mongoose'
import Refund from './Refund.js'

const pricingCalculationSchema = new mongoose.Schema(
  {
    fee: {
      type: Number,
      required: true,
      min: 0,
      max: 500000,
      immutable: true,
    },
    discountApplied: {
      type: Boolean,
      required: true,
      immutable: true,
    },
  },
  { _id: false },
)

const initialStatusByType = {
  'Additional Due': 'Pending',
  Credit: 'Pending',
  None: 'Settled',
}

const allowedStatusTransitions = {
  'Additional Due': {
    Pending: ['Paid', 'Cancelled'],
    Paid: [],
    Cancelled: [],
  },
  Credit: {
    Pending: ['Refunded', 'Cancelled'],
    Refunded: [],
    Cancelled: [],
  },
  None: {
    Settled: [],
  },
}

export const isValidPaymentAdjustmentTransition = (type, from, to) =>
  Boolean(allowedStatusTransitions[type]?.[from]?.includes(to))

const roundCurrency = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100

const failValidation = (document, path, message) => {
  document.invalidate(path, message)
  throw new mongoose.Error.ValidationError(document)
}

export const calculateNetSettledAmount = (payments, refunds) => {
  const realPaidPayments = new Map(
    payments
      .filter((payment) => payment.status === 'Paid' && payment.provider !== 'demo')
      .map((payment) => [String(payment._id), Number(payment.amount)]),
  )
  const paidTotal = [...realPaidPayments.values()].reduce((total, amount) => total + amount, 0)
  const refundedTotal = refunds
    .filter((refund) =>
      refund.status === 'Completed' &&
      realPaidPayments.has(String(refund.payment)),
    )
    .reduce((total, refund) => total + Number(refund.amount), 0)

  return Math.max(0, roundCurrency(paidTotal - refundedTotal))
}

const paymentAdjustmentSchema = new mongoose.Schema(
  {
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
    originalAppointmentDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    originalAppointmentTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
      immutable: true,
    },
    newAppointmentDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    newAppointmentTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
      immutable: true,
    },
    originalAppointmentFee: {
      type: Number,
      required: true,
      min: 0,
      max: 500000,
      immutable: true,
    },
    newAppointmentFee: {
      type: Number,
      required: true,
      min: 0,
      max: 500000,
      immutable: true,
    },
    pricingCalculation: {
      type: pricingCalculationSchema,
      required: true,
      immutable: true,
    },
    netSettledAmount: {
      type: Number,
      required: true,
      min: 0,
      max: 500000,
      immutable: true,
    },
    adjustmentAmount: {
      type: Number,
      required: true,
      min: 0,
      max: 500000,
      immutable: true,
    },
    adjustmentType: {
      type: String,
      enum: ['Additional Due', 'Credit', 'None'],
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Paid', 'Refunded', 'Cancelled', 'Settled'],
      required: true,
    },
    currency: {
      type: String,
      enum: ['BDT'],
      default: 'BDT',
      required: true,
      immutable: true,
    },
    relatedOriginalPayments: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment',
      }],
      required: true,
      immutable: true,
      validate: {
        validator: (payments) => payments.length > 0,
        message: 'At least one original payment reference is required.',
      },
    },
    relatedAdditionalPayment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    relatedRefunds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Refund',
    }],
    rescheduleRequestId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      immutable: true,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      immutable: true,
    },
    settledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    autoIndex: false,
    optimisticConcurrency: true,
  },
)

paymentAdjustmentSchema.pre('validate', function validateAdjustment() {
  const difference = roundCurrency(this.newAppointmentFee - this.netSettledAmount)
  const expectedType = difference > 0
    ? 'Additional Due'
    : difference < 0
      ? 'Credit'
      : 'None'

  if (this.pricingCalculation?.fee !== this.newAppointmentFee) {
    this.invalidate('pricingCalculation', 'Pricing result must match the new appointment fee.')
  }
  if (this.adjustmentType !== expectedType) {
    this.invalidate('adjustmentType', 'Adjustment type must match the new fee and net settled amount.')
  }
  if (this.adjustmentAmount !== Math.abs(difference)) {
    this.invalidate('adjustmentAmount', 'Adjustment amount must match the fee difference.')
  }
  if (this.relatedOriginalPayments.length !== new Set(
    this.relatedOriginalPayments.map(String),
  ).size) {
    this.invalidate('relatedOriginalPayments', 'Original payment references cannot be duplicated.')
  }
  if (this.relatedRefunds.length !== new Set(this.relatedRefunds.map(String)).size) {
    this.invalidate('relatedRefunds', 'Refund references cannot be duplicated.')
  }

  if (this.isNew && this.status !== initialStatusByType[this.adjustmentType]) {
    this.invalidate('status', 'New adjustments must start in their initial status.')
  } else if (!this.isNew && this.isModified('status')) {
    const previousStatus = this.$locals.persistedStatus
    if (!isValidPaymentAdjustmentTransition(this.adjustmentType, previousStatus, this.status)) {
      this.invalidate('status', 'This payment adjustment status transition is not allowed.')
    }
  }

  if (this.status === 'Paid' && !this.relatedAdditionalPayment) {
    this.invalidate('relatedAdditionalPayment', 'A Paid adjustment requires an additional payment reference.')
  }
  if (this.status === 'Refunded' && this.relatedRefunds.length === 0) {
    this.invalidate('relatedRefunds', 'A Refunded adjustment requires refund references.')
  }
  if (['Paid', 'Refunded', 'Settled'].includes(this.status) && !this.settledAt) {
    this.invalidate('settledAt', 'A completed adjustment requires a settlement timestamp.')
  }
  if (this.adjustmentType === 'Credit' &&
      this.status === 'Cancelled' &&
      !this.cancellationReason) {
    this.invalidate('cancellationReason', 'Cancelling a credit adjustment requires a reason.')
  }

  const isTerminal = ['Paid', 'Refunded', 'Cancelled', 'Settled'].includes(
    this.$locals.persistedStatus,
  )
  if (!this.isNew && isTerminal &&
      (this.isModified('relatedAdditionalPayment') ||
        this.isModified('relatedRefunds') ||
        this.isModified('cancellationReason'))) {
    this.invalidate('status', 'Completed adjustment history cannot be changed.')
  }
})

paymentAdjustmentSchema.post('init', function rememberPersistedStatus(document) {
  document.$locals.persistedStatus = document.status
})

paymentAdjustmentSchema.post('save', function rememberSavedStatus(document) {
  document.$locals.persistedStatus = document.status
})

const requireTransaction = (document) => {
  const session = document.$session()
  if (!session?.inTransaction()) {
    throw new Error('Payment adjustment writes require an active MongoDB transaction.')
  }
  return session
}

paymentAdjustmentSchema.pre('save', async function validateAdjustmentReferences() {
  if (this.isNew) {
    const session = requireTransaction(this)
    const Appointment = mongoose.model('Appointment')
    const appointment = await Appointment.findOne({
      _id: this.appointment,
      patient: this.patient,
      appointmentDate: this.originalAppointmentDate,
      appointmentTime: this.originalAppointmentTime,
      fee: this.originalAppointmentFee,
      status: { $nin: ['Cancelled', 'Completed'] },
    })
      .session(session)
      .select('_id')
      .lean()
    if (!appointment) {
      failValidation(
        this,
        'appointment',
        'The appointment no longer matches the original adjustment snapshot.',
      )
    }

    const Payment = mongoose.model('Payment')
    const payments = await Payment.find({
      appointment: this.appointment,
      patient: this.patient,
      status: 'Paid',
    })
      .session(session)
      .select('_id provider amount status')
      .lean()
    const paymentIds = payments.map((payment) => String(payment._id)).sort()
    const originalPaymentIds = this.relatedOriginalPayments.map(String).sort()
    if (
      paymentIds.length !== originalPaymentIds.length ||
      paymentIds.some((paymentId, index) => paymentId !== originalPaymentIds[index])
    ) {
      failValidation(
        this,
        'relatedOriginalPayments',
        'Original payment references must match the appointment payment history.',
      )
    }

    const realPaymentIds = payments
      .filter((payment) => payment.provider !== 'demo')
      .map((payment) => payment._id)
    const refunds = realPaymentIds.length
      ? await Refund.find({
        payment: { $in: realPaymentIds },
        status: 'Completed',
      })
        .session(session)
        .select('payment amount status')
        .lean()
      : []
    const settledAmount = calculateNetSettledAmount(payments, refunds)
    if (settledAmount !== this.netSettledAmount) {
      failValidation(
        this,
        'netSettledAmount',
        'Net settled amount must exclude Demo payments and include completed refunds.',
      )
    }

    const PaymentAdjustment = mongoose.model('PaymentAdjustment')
    const duplicateRequest = await PaymentAdjustment.findOne({
      rescheduleRequestId: this.rescheduleRequestId,
    })
      .session(session)
      .select('_id')
      .lean()
    if (duplicateRequest) {
      failValidation(
        this,
        'rescheduleRequestId',
        'This reschedule request already has a payment adjustment.',
      )
    }

    const existingPending = await PaymentAdjustment.findOne({
      appointment: this.appointment,
      status: 'Pending',
    })
      .session(session)
      .select('_id')
      .lean()
    if (existingPending) {
      failValidation(
        this,
        'appointment',
        'The appointment already has a pending financial adjustment.',
      )
    }
    return
  }

  if (!this.isModified('status')) return
  const session = this.$session()
  if (!session?.inTransaction()) {
    failValidation(
      this,
      'status',
      'Financial status transitions require an active transaction.',
    )
  }

  if (this.status === 'Paid') {
    const Payment = mongoose.model('Payment')
    const additionalPayment = await Payment.findOne({
      _id: this.relatedAdditionalPayment,
      appointment: this.appointment,
      patient: this.patient,
      status: 'Paid',
      provider: { $ne: 'demo' },
    })
      .session(session)
      .select('_id amount')
      .lean()

    if (!additionalPayment ||
        roundCurrency(additionalPayment.amount) !== this.adjustmentAmount ||
        this.relatedOriginalPayments.some(
          (paymentId) => String(paymentId) === String(additionalPayment._id),
        )) {
      failValidation(
        this,
        'relatedAdditionalPayment',
        'An adjustment can be Paid only after its separate, non-demo payment is Paid.',
      )
    }

    const PaymentAdjustment = mongoose.model('PaymentAdjustment')
    const alreadySettledAdjustment = await PaymentAdjustment.findOne({
      relatedAdditionalPayment: additionalPayment._id,
      _id: { $ne: this._id },
    })
      .session(session)
      .select('_id')
      .lean()
    if (alreadySettledAdjustment) {
      failValidation(
        this,
        'relatedAdditionalPayment',
        'An additional payment cannot settle multiple adjustments.',
      )
    }
  }

  if (this.status === 'Refunded') {
    const Payment = mongoose.model('Payment')
    const refunds = await Refund.find({
      _id: { $in: this.relatedRefunds },
      appointment: this.appointment,
      patient: this.patient,
      payment: { $in: this.relatedOriginalPayments },
      status: 'Completed',
    })
      .session(session)
      .select('payment amount status')
      .lean()
    const realPayments = await Payment.find({
      _id: { $in: refunds.map((refund) => refund.payment) },
      appointment: this.appointment,
      patient: this.patient,
      status: 'Paid',
      provider: { $ne: 'demo' },
    })
      .session(session)
      .select('_id')
      .lean()
    const realPaymentIds = new Set(realPayments.map((payment) => String(payment._id)))
    const refundedAmount = roundCurrency(
      refunds
        .filter((refund) => realPaymentIds.has(String(refund.payment)))
        .reduce((total, refund) => total + Number(refund.amount), 0),
    )

    if (refundedAmount !== this.adjustmentAmount) {
      failValidation(
        this,
        'relatedRefunds',
        'A Credit can be Refunded only after its full external refund is recorded as Completed.',
      )
    }
  }
})

paymentAdjustmentSchema.pre('deleteOne', { document: true, query: false }, function preventDocumentDelete() {
  throw new Error('Payment adjustment records cannot be deleted.')
})

for (const operation of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne', 'findOneAndReplace']) {
  paymentAdjustmentSchema.pre(operation, function preventAdjustmentHistoryMutation() {
    throw new Error('Payment adjustment records cannot be deleted or replaced.')
  })
}

for (const operation of ['updateOne', 'updateMany', 'findOneAndUpdate']) {
  paymentAdjustmentSchema.pre(operation, function preventUnvalidatedAdjustmentUpdate() {
    throw new Error('Payment adjustments must be changed through validated document saves.')
  })
}

paymentAdjustmentSchema.index(
  { rescheduleRequestId: 1 },
  { unique: true, name: 'payment_adjustment_request_id_unique' },
)
paymentAdjustmentSchema.index({ appointment: 1, createdAt: -1 })
paymentAdjustmentSchema.index(
  { appointment: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'Pending' },
    name: 'appointment_one_pending_payment_adjustment',
  },
)
paymentAdjustmentSchema.index(
  { relatedAdditionalPayment: 1 },
  {
    unique: true,
    partialFilterExpression: { relatedAdditionalPayment: { $type: 'objectId' } },
    name: 'payment_adjustment_additional_payment_unique',
  },
)

const PaymentAdjustment = mongoose.model('PaymentAdjustment', paymentAdjustmentSchema)

export default PaymentAdjustment
