import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchPayment, initiatePayment } from '../services/paymentApi'
import './PaymentResult.css'

const statusClass = (status) => status.toLowerCase()

const getResultMessage = (payment) => {
  if (payment.provider !== 'demo') {
    return 'This is a historical payment record. Demo mode does not contact external payment providers.'
  }
  if (payment.status === 'Paid') {
    return 'The demo payment succeeded and the appointment is confirmed. No real money was charged.'
  }
  if (payment.status === 'Failed') {
    return 'The demo payment was simulated as failed. The appointment remains unconfirmed and no payment was made.'
  }
  if (payment.status === 'Cancelled') {
    return 'This demo payment was cancelled. No real money was charged.'
  }
  return 'Choose a simulated outcome to complete this demo payment. No real money will be charged.'
}

const PaymentResult = () => {
  const [searchParams] = useSearchParams()
  const paymentId = searchParams.get('paymentId')
  const [result, setResult] = useState({
    paymentId: null,
    payment: null,
    loading: false,
    error: '',
  })
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!paymentId) {
      return undefined
    }

    const controller = new AbortController()
    fetchPayment(paymentId, controller.signal)
      .then((payment) => {
        setResult({ paymentId, payment, loading: false, error: '' })
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setResult({
            paymentId,
            payment: null,
            loading: false,
            error: requestError.response?.data?.message ||
              'Unable to load this payment record.',
          })
        }
      })

    return () => controller.abort()
  }, [paymentId])

  const currentResult = !paymentId
    ? {
      payment: null,
      loading: false,
      error: 'Payment reference is missing.',
    }
    : result.paymentId === paymentId
      ? result
      : {
        payment: null,
        loading: Boolean(paymentId),
        error: '',
      }

  const handleRetry = async () => {
    const payment = currentResult.payment
    if (!payment || payment.provider !== 'demo') {
      return
    }

    setActionError('')
    setActionLoading(true)
    try {
      const appointmentId = typeof payment.appointment === 'object'
        ? payment.appointment?._id
        : payment.appointment
      const checkout = await initiatePayment({
        appointmentId,
        method: payment.method,
        cardBrand: payment.cardBrand,
      })
      window.location.assign(checkout.checkoutUrl)
    } catch (requestError) {
      setActionError(requestError.response?.data?.message || 'Unable to retry demo checkout.')
      setActionLoading(false)
    }
  }

  const payment = currentResult.payment

  return (
    <main className="payment-result-page">
      <section className="payment-result-card">
        <span className="payment-result-eyebrow">DEMO PAYMENT UPDATE</span>
        <h1>Appointment payment</h1>

        {currentResult.loading && <p role="status">Loading payment record...</p>}
        {currentResult.error && (
          <p className="payment-result-error" role="alert">{currentResult.error}</p>
        )}

        {payment && (
          <>
            <p className={`payment-result-status ${statusClass(payment.status)}`}>
              {payment.status}
            </p>
            <p>{getResultMessage(payment)}</p>
            <dl>
              <div><dt>Amount</dt><dd>৳{payment.amount} {payment.currency}</dd></div>
              <div><dt>Payment method</dt><dd>{payment.method}</dd></div>
              <div>
                <dt>{payment.provider === 'demo' ? 'Demo transaction ID' : 'Transaction reference'}</dt>
                <dd>{payment.merchantTransactionId}</dd>
              </div>
            </dl>
            {payment.provider === 'demo' && payment.status === 'Pending' && (
              <Link
                className="payment-result-action"
                to={`/payment/demo?paymentId=${encodeURIComponent(payment._id)}`}
              >
                Continue demo checkout
              </Link>
            )}
            {payment.provider === 'demo' &&
              (payment.status === 'Failed' || payment.status === 'Cancelled') && (
                <button
                  type="button"
                  className="payment-result-action"
                  disabled={actionLoading}
                  onClick={handleRetry}
                >
                  {actionLoading ? 'Preparing demo checkout...' : 'Retry demo checkout'}
                </button>
              )}
          </>
        )}

        {actionError && <p className="payment-result-error" role="alert">{actionError}</p>}
        <Link to="/my-appointments">View My Appointments</Link>
      </section>
    </main>
  )
}

export default PaymentResult
