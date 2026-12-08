type LinkedInEvent = {
  memberId: number
  action: 'connect' | 'accept'
  profileUrl: string
  occurredAt: string
}

export const linkedinEvents: LinkedInEvent[] = [
  {
    memberId: 1,
    action: 'connect',
    profileUrl: 'https://www.linkedin.com/in/example-profile/',
    occurredAt: '2026-11-24T10:00:00Z',
  },
]