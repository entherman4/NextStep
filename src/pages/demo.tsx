import { useState } from 'react'
import { Dashboard } from '../interntrack/Dashboard'
import { demoEntries } from '../interntrack/demo'
import { duplicates, updateProgress, type ApplicationAction } from '../interntrack/model'

export default function Demo() {
  const [rows, setRows] = useState(demoEntries)
  async function change(change: ApplicationAction) {
    if (change.type === 'delete') {
      setRows(previous => previous.filter(row => row.recordId !== change.id))
      return
    }
    if (rows.some(row => row.recordId !== change.id && duplicates(row.data, change.application))) {
      throw new Error('An application for this company and position already exists. Check the requisition ID.')
    }
    const stamp = new Date().toISOString()
    setRows(previous => change.mode === 'create'
      ? [{ recordId: change.id, data: change.application, createdAt: stamp, updatedAt: stamp, progress: updateProgress(change.application.status, stamp) }, ...previous]
      : previous.map(row => row.recordId === change.id ? { ...row, data: change.application, updatedAt: stamp, progress: updateProgress(change.application.status, stamp, row) } : row))
  }
  return <><title>Demo | NextStep</title><meta name="robots" content="noindex" /><Dashboard rows={rows} name="Jamie Chen" demo onChange={change} /></>
}
