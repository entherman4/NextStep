import type { Env } from '../../worker'

export function accountRoom(env: Env, userId: string) {
  return env.RECORD_ROOMS.getByName(`account:${userId}`)
}
