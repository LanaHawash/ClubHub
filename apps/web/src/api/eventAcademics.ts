export type EventFaculty = {
  id: string
  name: string
}

export type EventMajor = {
  id: string
  name: string
  facultyId: string
}

export type EventFacultyGroup =
  EventFaculty & {
    majors: EventMajor[]
  }

export async function getEventAcademicOptions(
  signal?: AbortSignal,
): Promise<EventFacultyGroup[]> {
  const [facultiesResponse, majorsResponse] =
    await Promise.all([
      fetch('/api/university/faculties', {
        signal,
        cache: 'no-store',
      }),

      fetch('/api/university/majors', {
        signal,
        cache: 'no-store',
      }),
    ])

  if (
    !facultiesResponse.ok ||
    !majorsResponse.ok
  ) {
    throw new Error(
      'Unable to load university faculties and majors.',
    )
  }

  const faculties: EventFaculty[] =
    await facultiesResponse.json()

  const majors: EventMajor[] =
    await majorsResponse.json()

  return faculties.map(faculty => ({
    ...faculty,

    majors: majors.filter(
      major =>
        major.facultyId === faculty.id,
    ),
  }))
}