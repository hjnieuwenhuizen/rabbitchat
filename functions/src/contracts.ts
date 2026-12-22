import type { Card, Profile, Search, Goal } from './discovery.ts'
export const queueLeaseMs = 45_000
export const consentWindowMs = 45_000
export const callDurationMs = 15 * 60_000

export const topics = ['Music', 'Gaming', 'Film', 'Outdoors', 'Art', 'Sports', 'Food', 'Travel'] as const
export type Topic = (typeof topics)[number]
export const reasons = [
    'Possibly under 18',
    'Harassment',
    'Sexual content',
    'Spam',
    'Safety concern',
] as const
export type Reason = (typeof reasons)[number]
export type Phase = 'waiting' | 'found' | 'live' | 'ended'

export interface Session {
    id: string
    phase: Phase
    room: string
    shared: Topic[]
    card?: Card
    goal?: Goal
    other: string
    offerer: boolean
    accepted: boolean
    remoteSDP: string
    expires: number
    revision: number
}

export type Command =
    | { type: 'join'; id: string; topics: Topic[]; profile: Profile; search: Search; reconnect?: string }
    | { type: 'refresh' | 'accept' | 'leave' | 'block' | 'ice'; id: string; room: string }
    | { type: 'report'; id: string; room: string; reason: Reason }
    | { type: 'signal'; id: string; room: string; sdp: string }

export type Choice = 'keep' | 'later' | 'pass'

export interface Letter {
    mine: boolean
    text: string
    time: number
}

export interface Contact {
    room: string
    name: string
    choice: Choice | ''
    connected: boolean
    messages: Letter[]
    shared: Topic[]
    time: number
}

export type SocialCommand =
    | { type: 'list' }
    | { type: 'thread'; room: string }
    | { type: 'decide'; room: string; choice: Choice }
    | { type: 'message'; room: string; text: string }
    | { type: 'remove'; room: string; reason?: Reason }
