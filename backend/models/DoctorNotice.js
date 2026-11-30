import mongoose from 'mongoose'

const doctorNoticeSchema = new mongoose.Schema(
  {
    doctorId: {
      type: String,
      ref: 'Doctor',
      required: true,
      unique: true,
      trim: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    returnDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    published: { type: Boolean, default: false },
  },
  { timestamps: true },
)

const DoctorNotice = mongoose.model('DoctorNotice', doctorNoticeSchema)

export default DoctorNotice
