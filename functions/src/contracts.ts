export const topics = ['Music', 'Gaming', 'Film', 'Outdoors', 'Art', 'Sports', 'Food', 'Travel'] as const
export type Topic = (typeof topics)[number]
export const reasons = ['Harassment', 'Sexual content', 'Spam', 'Safety concern'] as const
export type Reason = (typeof reasons)[number]
export type Phase = 'waiting' | 'found' | 'live' | 'ended'
export interface Session {
  id: string
  phase: Phase
  room: string
  shared: Topic[]
  other: string
  offerer: boolean
  accepted: boolean
  remoteSDP: string
  expires: number
  revision: number
}
export type Command =
  | { type: 'join'; id: string; topics: Topic[] }
  | { type: 'refresh' | 'accept' | 'leave' | 'block' | 'ice'; id: string; room: string }
  | { type: 'report'; id: string; room: string; reason: Reason }
  | { type: 'signal'; id: string; room: string; sdp: string }
