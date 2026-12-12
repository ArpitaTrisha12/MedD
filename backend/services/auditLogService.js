import AuditLog from '../models/AuditLog.js'

export const recordAudit = async ({
  action,
  userId,
  userRole,
  relatedRecordId,
  module,
  operationType,
  session,
}) => {
  const entry = {
    action,
    userId,
    userRole,
    relatedRecordId: String(relatedRecordId),
    module,
    operationType,
  }

  if (!session) {
    return AuditLog.create(entry)
  }

  const [createdEntry] = await AuditLog.create([entry], { session })
  return createdEntry
}
