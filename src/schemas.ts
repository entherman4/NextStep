import { applicationsSchema } from './interntrack/schema'
import { usersSchema } from './schemas/users-schema'

export const schemas = [{ ...usersSchema, roster: 'read-policy' as const }, applicationsSchema]
