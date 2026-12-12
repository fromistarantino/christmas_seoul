/**
 * 관리자가 고른 옷(모자와 목도리의 색). 촬영할 때 원하는 조합으로 입으려고 둔다.
 *
 * 고른 색은 이 브라우저에만 기억하고, 주소에 ?admin=1 이 붙어 있을 때 입장하면서 입는다.
 * 옷은 입장할 때 한 번 서버에 알리므로, 바꾸면 화면을 다시 열어야 한다.
 * 닉네임은 고를 수 없다(늘 무작위).
 */
import { OUTFIT_COLORS } from '../world/characters'
import { isAdminMode } from './flyMode'

const KEY = 'christmas-seoul-admin-look'

export interface AdminLook {
  hatColor: string
  scarfColor: string
}

/** 기억해 둔 옷. 관리자 주소가 아니거나 고른 적이 없으면 null */
export function readAdminLook(): AdminLook | null {
  if (!isAdminMode()) return null
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<AdminLook> | null
    if (saved && OUTFIT_COLORS.includes(saved.hatColor ?? '') && OUTFIT_COLORS.includes(saved.scarfColor ?? '')) {
      return { hatColor: saved.hatColor!, scarfColor: saved.scarfColor! }
    }
  } catch {
    // 읽지 못하면 무작위 옷으로 들어간다.
  }
  return null
}

/** 옷을 기억해 둔다. null이면 지운다(다시 무작위). */
export function saveAdminLook(look: AdminLook | null) {
  try {
    if (look) window.localStorage.setItem(KEY, JSON.stringify(look))
    else window.localStorage.removeItem(KEY)
  } catch {
    // 저장하지 못하면 다음에 들어올 때 무작위 옷이 된다.
  }
}
