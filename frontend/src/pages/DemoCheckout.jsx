import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { completeDemoPayment, fetchPayment } from '../services/paymentApi'
import './DemoCheckout.css'

const methodNames = {
  bkash: 'bKash',
  nagad: 'Nagad',
  card: 'Credit/Debit Card',
}

const DemoCheckout = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const paymentId = searchParams.get('paymentId')
  const [payment, setPayment] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!paymentId) {
      return undefined
    }

    const controller = new AbortController()
    fetchPayment(paymentId, controller.signal)
      .then((loadedPayment) => {
        if (loadedPayment.provider !== 'demo') {
          setError('This checkout only supports demo payment records.')
          return
        }
        setPayment(loadedPayment)
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(
            requestError.response?.data?.message ||
            'Unable to load this demo payment.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [paymentId])

  const checkoutError = paymentId ? error : 'Payment reference is missing.'

  const handleOutcome = async (outcome) => {
    setError('')
    setSubmitting(outcome)
    try {
      await completeDemoPayment(paymentId, outcome)
      navigate(`/payment/result?paymentId=${encodeURIComponent(paymentId)}`, {
        replace: true,
      })
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        'Unable to record the simulated payment result.',
      )
      setSubmitting('')
    }
  }

  return (
    <main className="demo-checkout-page">
      <section className="demo-checkout-card" aria-labelledby="demo-checkout-title">
        <div className="demo-checkout-banner">
          <span>ACADEMIC DEMONSTRATION</span>
          <strong>DEMO MODE</strong>
        </div>
        <h1 id="demo-checkout-title">Demo checkout</h1>
        <p className="demo-checkout-disclaimer">
          No payment gateway is contacted and no real money is charged. Choose an outcome below
          to test the appointment flow.
        </p>

        {paymentId && loading && <p role="status">Loading demo payment...</p>}
        {checkoutError && <p className="demo-checkout-error" role="alert">{checkoutError}</p>}

        {payment && (
          <>
            <dl className="demo-checkout-details">
              <div>
                <dt>Method</dt>
                <dd>{methodNames[payment.method] || payment.method} · Demo</dd>
              </div>
              {payment.cardBrand && (
                <div>
                  <dt>Card network</dt>
                  <dd>{payment.cardBrand === 'mastercard' ? 'Mastercard' : 'Visa'}</dd>
                </div>
              )}
              <div>
                <dt>Amount</dt>
                <dd>৳{payment.amount} {payment.currency}</dd>
              </div>
              <div>
                <dt>Demo transaction ID</dt>
                <dd>{payment.merchantTransactionId}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{payment.status}</dd>
              </div>
            </dl>

            {payment.status === 'Pending' ? (
              <div className="demo-checkout-actions">
                <button
                  type="button"
                  className="demo-success-button"
                  disabled={Boolean(submitting)}
                  onClick={() => handleOutcome('success')}
                >
                  {submitting === 'success' ? 'Recording result...' : 'Simulate successful payment'}
                </button>
                <button
                  type="button"
                  className="demo-failure-button"
                  disabled={Boolean(submitting)}
                  onClick={() => handleOutcome('failure')}
                >
                  {submitting === 'failure' ? 'Recording result...' : 'Simulate failed payment'}
                </button>
              </div>
            ) : (
              <Link
                className="demo-result-link"
                to={`/payment/result?paymentId=${encodeURIComponent(payment._id)}`}
              >
                View payment result
              </Link>
            )}
          </>
        )}

        <Link className="demo-checkout-back" to="/my-appointments">
          Back to My Appointments
        </Link>
      </section>
    </main>
  )
}

export default DemoCheckout
