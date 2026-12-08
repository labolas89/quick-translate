# quick-translate

Claude Code용 mod. 에이전트가 영어로 보고했을 때, 메시지에 커서를 올리면 그 자리에서 번역해 보여 준다.
기본은 메시지 바로 아래 상자로 펼쳤다가 커서를 치우면 접는다(`tipStyle: box`). 메시지가 길어 끝이 화면
밖이면 상자도 보이지 않는 곳에 펼쳐지므로, 그때는 상자 대신 프롬프트 바로 위에 카드로 띄운다. 줄을 전혀 차지하지 않는
툴팁도 고를 수 있다(`tipStyle: overlay`): 번역이 그 메시지 블록 안에 들어가면 블록 위쪽부터 덮어 그리고,
넘치면 프롬프트 바로 위에 떠서 그린다(블록 밖은 앱이 잘라 내서 보이지 않기 때문이다).
기본 엔진은 구글 번역이라 토큰을 쓰지 않고, 번역문은 화면에만 그려져 대화 컨텍스트에 들어가지 않는다.

A Claude Code mod that translates an agent's reply in place, as a hover tooltip, without spending tokens or context.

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

- **호버 자동 번역**: 대상 언어가 적은 에이전트 메시지에 커서를 1초 올려 두면 번역이 툴팁으로 뜬다.
  번역은 뜨기 0.5초 전부터 미리 시작해 두므로 1초가 되는 순간 바로 보인다. 커서를 치우면 사라지고,
  다시 올리면 1초 뒤에 다시 뜬다(번역은 다시 하지 않는다). 단위는 줄이나 문단이 아니라 메시지 블록이다.
- **툴팁 위로 커서를 옮겨도** 툴팁은 접히지 않는다. 카드가 가만있는 커서 아래에 떠서 커서를 덮어도
  카드 위에 있는 것으로 보아 접지 않는다(다른 메시지로 옮기거나 카드에서 벗어나면 접힌다). 툴팁에 다 들어가지 않는 긴 번역은 잘리고, 툴팁
  본문을 누르면 옆의 번역 패널에서 전체를 본다.
- **⚙ 설정**: 번역 상자(또는 툴팁의 제목 줄)와 번역 패널에 있는 이 버튼을 누르면 옆에 설정 패널이 열린다.
  표시 방식·대기 시간·미리 번역·호버 기준·엔진·언어·모델을 거기서 바로 바꾼다. 바꾼 값은 곧바로 적용되고,
  언어·엔진·모델을 바꾸면 이미 옮긴 메시지도 다음 호버에 새 설정으로 다시 옮긴다. 실패한 번역도 다음 호버에 다시 시도한다.
- **`/translate-settings`**: 같은 설정 패널을 명령으로 연다.
- **`/translate [글]`**: 글을 적으면 그 글을, 적지 않으면 선택 영역이나 마지막 보고를 옮겨 나에게만 보여 준다.

툴팁과 펼침 상자는 데스크톱 앱(Code 탭)과 터미널의 전체 화면 모드에서 뜨고, 그 밖의 화면(VS Code,
모바일)에서는 번역이 메시지 아래 상자에 붙는다. `overlay` 툴팁은 테마와 상관없이 어두운 배경에 밝은
글자로 그린다(굵게·제목 표시는 걷어 낸 글로 보인다).

## 옵션

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `language` | `ko` | 번역 대상 언어 코드 |
| `engine` | `google` | `google`: 구글 번역, 실패할 때만 모델. `claude`: 항상 모델 |
| `model` | `haiku` | 모델로 옮길 때 쓰는 모델 |
| `hoverSeconds` | `1` | 툴팁이 뜨기까지 커서가 머무는 시간(초). `0`이면 호버 번역을 끔 |
| `prefetchSeconds` | `0.5` | 툴팁이 뜨기 이만큼 전부터 번역을 시작(초). 커서가 스친 메시지는 보내지 않도록 최소 0.2초는 머문 뒤 시작 |
| `tipStyle` | `box` | `box`: 메시지 아래 상자, 호버하는 동안만 펼침(메시지 끝이 화면 밖이면 프롬프트 위 카드). `overlay`: 줄을 차지하지 않는 툴팁 |
| `hoverBelowPercent` | `30` | 대상 언어 글자가 이 비율(%) 미만인 메시지만 호버로 번역 |

값은 **⚙ 설정** 패널이나 `/plugin configure quick-translate`로 바꾸거나, 셸에서 JSON을 넘긴다(`<marketplace>`는 `claude plugin list`에 보이는 이름):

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
