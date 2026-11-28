import type { CollectionSchema } from 'deepspace/schema'
import { collection, statuses, statusHistorySize } from './model'

export const applicationsSchema: CollectionSchema = {
  name: collection,
  columns: [
    { name: 'company', storage: 'text', interpretation: 'plain', required: true, maxLength: 100 },
    { name: 'role', storage: 'text', interpretation: 'plain', required: true, maxLength: 120 },
    { name: 'requisitionId', storage: 'text', interpretation: 'plain', maxLength: 80 },
    { name: 'status', storage: 'text', interpretation: { kind: 'select', options: [...statuses] }, required: true },
    { name: 'deadline', storage: 'text', interpretation: 'plain', maxLength: 10 },
    { name: 'nextAction', storage: 'text', interpretation: 'plain', maxLength: 240 },
    { name: 'statusHistory', storage: 'text', interpretation: 'plain', maxLength: statusHistorySize },
  ],
  permissions: {
    anonymous: { read: false, create: false, update: false, delete: false },
    '*': { read: 'own', create: false, update: false, delete: false },
  },
}
