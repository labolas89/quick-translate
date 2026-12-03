/**
 * 툴팁 카드의 크기 셈. 화면 쪽 카드(`tip.tsx`)가 본문을 자를 때와, 훅
 * 모듈이 카드를 메시지 블록 안에 그릴지 정할 때 같은 셈을 쓴다.
 */

// 툴팁 카드의 색. 카드는 대화 위에 겹쳐 원문을 가려야 하는데 테마의 배경색을
// 읽을 길이 없다. 그래서 배경과 글자색을 함께 고정해 밝은 테마와 어두운 테마
// 어디서든 읽히게 한다. 테두리는 훅 모듈이 카드 바깥에 두르므로 여기서 함께
// 쓴다.
export const CARD = {
  background: '#1f2430',
  text: '#e6e8ee',
  heading: '#9aa3b5',
  border: '#4b5468',
} as const

// 제목 한 줄과, 잘렸을 때의 안내 한 줄. 둘 다 넘치면 줄 끝을 잘라 한 줄로 둔다.
export const HEADING_ROWS = 1
export const NOTE_ROWS = 1


/** 테두리와 여백이 차지하는 줄과 칸. 테두리는 위아래·좌우 한 칸씩이다. */
export const chromeOf = (isFramed: boolean) => ({
  rows: HEADING_ROWS + (isFramed ? 2 : 0),
  // 좌우 안쪽 여백 한 칸씩, 테두리가 있으면 한 칸씩 더.
  columns: 2 + (isFramed ? 2 : 0),
})

/** 한 글자가 차지하는 칸: 한글·한자·가나·전각 기호는 두 칸이다. */
export const cellsOf = (char: string) => {
  const code = char.codePointAt(0) ?? 0

  return (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    code >= 0x1f300
    ? 2
    : 1
}

/**
 * 본문을 `rows`줄 안에 들어가게 자른다. 줄바꿈은 화면이 하므로 여기서는
 * 각 줄이 몇 줄로 접힐지만 세어, 넘치는 곳에서 끊는다.
 */
export const clip = (body: string, width: number, rows: number) => {
  const kept: string[] = []
  let used = 0

  for (const line of body.split('\n')) {
    let cells = 0
    let taken = ''

    for (const char of line) {
      const size = cellsOf(char)
      const lineRows = Math.max(1, Math.ceil((cells + size) / width))

      if (used + lineRows > rows) {
        if (taken !== '') {
          kept.push(taken)
        }


        return { text: kept.join('\n'), isCut: true }
      }

      cells += size
      taken += char
    }

    used += Math.max(1, Math.ceil(cells / width))

    if (used > rows) {
      return { text: kept.join('\n'), isCut: true }
    }

    kept.push(taken)
  }

  return { text: kept.join('\n'), isCut: false }
}

/** 본문이 `width`칸 너비에서 몇 줄로 접히는지. */
export const rowsOf = (body: string, width: number) =>
  body.split('\n').reduce((sum, line) => {
    let cells = 0

    for (const char of line) {
      cells += cellsOf(char)
    }

    return sum + Math.max(1, Math.ceil(cells / width))
  }, 0)
