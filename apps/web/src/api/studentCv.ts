import { eventRequest } from './events.ts'
import type { StudentCvContent, StudentCvDraft, StudentCvSources } from './studentCv.types.ts'

const path = '/students/me/cv'

export const getStudentCv = (accessToken: string, signal?: AbortSignal) =>
  eventRequest<StudentCvDraft>(path, { accessToken, signal })

export const getStudentCvSources = (accessToken: string, signal?: AbortSignal) =>
  eventRequest<StudentCvSources>(`${path}/sources`, { accessToken, signal })

export const saveStudentCv = (accessToken: string, version: number, content: StudentCvContent) =>
  eventRequest<StudentCvDraft>(path, { accessToken, method: 'PUT', body: { version, content } })
