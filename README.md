# quick-translate

Claude Code용 mod. 에이전트가 영어로 보고했을 때, 그 자리에서 번역해 메시지 바로 아래에 보여준다.
기본 엔진은 구글 번역이라 토큰을 쓰지 않고, 번역문은 화면에만 그려져 대화 컨텍스트에 들어가지 않는다.

A Claude Code mod that translates an agent's reply in place, under the message, without spending tokens or context.

## 설치

터미널 세션의 프롬프트에서:

```
/plugin install quick-translate --marketplace labolas89/quick-translate
```

셸에서:

```
claude plugin install quick-translate --marketplace labolas89/quick-translate
```

데스크톱 앱(`/plugin`이 없는 곳)에서는 프롬프트 옆 **+** → **Plugins** → **Add marketplace**에
`labolas89/quick-translate`를 넣고 **Add plugin**.

설치 중 `Add marketplace?`에는 `y`, 범위는 user를 고른다. 새로 시작하는 세션부터 적용된다.

## 쓰는 법

- **메시지 우클릭 → 이 메시지 번역**: 메시지 아래 상자에 번역이 붙는다. 다시 우클릭하면 숨기기/보기.
- **드래그 후 우클릭 → 선택 영역 번역**: 선택한 부분만 옮긴다. 에이전트 메시지 밖이면 옆의 번역 패널에 나온다.
- **`/translate [글]`**: 우클릭이 없는 터미널용. 글을 적지 않으면 선택 영역이나 마지막 보고를 옮긴다.
- **호버 자동 번역**: 대상 언어가 적은 에이전트 메시지에 커서를 몇 초 올려 두면 자동으로 번역한다.
  단위는 줄이나 문단이 아니라 메시지 블록이다.

우클릭 메뉴는 데스크톱 앱에서만 뜬다.

## 옵션

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `language` | `ko` | 번역 대상 언어 코드 |
| `engine` | `google` | `google`: 구글 번역, 실패할 때만 모델. `claude`: 항상 모델 |
| `model` | `haiku` | 모델로 옮길 때 쓰는 모델 |
| `hoverSeconds` | `2` | 호버 자동 번역까지 머무는 시간(초). `0`이면 끔 |
| `hoverBelowPercent` | `30` | 대상 언어 글자가 이 비율(%) 미만인 메시지만 호버로 번역 |

값은 `/plugin configure quick-translate`로 바꾸거나, 셸에서 JSON을 넘긴다(`<marketplace>`는 `claude plugin list`에 보이는 이름):

```
echo '{"hoverSeconds":3}' | claude plugin configure quick-translate@<marketplace> --values-stdin
```

## 알아둘 점

- **원문이 구글로 나간다.** `engine`이 `google`이면 번역할 글(코드 블록 제외)이
  `translate.googleapis.com`으로 전송된다. 밖으로 내보내면 안 되는 내용이면 `engine`을 `claude`로 둔다.
- 구글 쪽은 키 없는 비공식 공개 엔드포인트라 보장이 없다. 막히면(예: HTTP 429) 자동으로 모델이 옮기고,
  번역 상자의 제목 줄에 그 사실이 표시된다. 이때만 토큰을 쓴다.
- 코드 블록은 보내지 않고 원문 그대로 되돌려 넣는다.

## 개발

```
claude plugin validate .
claude plugin test .
```
