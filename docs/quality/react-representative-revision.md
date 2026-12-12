# React代表教材改訂（#260）

## 2026-12-12 配信版

[PR #302](https://github.com/santa928/tsumucode/pull/302) の改訂を含む
[配信 Source](https://github.com/santa928/tsumucode/tree/ee259c15ce48ecd63cd18ac4cc4ee6d492d40c91)
は4章21教材。追加したフォーム、Effect、読書3教材、温度表示の6目標にはそれぞれ校正・初見・回復・制作の
[受入記録](content-v2-receipts.json)がある。観測した版を各記録に保持し、旧版で起きた初回停止は下記の履歴に残した。
初見・回復・制作はAIによる模擬操作で、実人での学習効果は未測定。

旧クイズ3教材の移動は[移行宣言](movement-v2.json)と[元の配信記録](movement-react-baseline-proof-v2.json)に基づく。
旧クイズで合格した学習者も、新しい読書課題は自分で取り組む。
[正式資格](https://github.com/santa928/tsumucode/actions/runs/48917898308/job/150488774288)と
[配信](https://github.com/santa928/tsumucode/actions/runs/48917898308/job/150489543359)が成功し、
公開サイトでは追加6教材と移動3教材で、未達判定、正答、再読込後の下書きを確認した。
この確認には作者の解答例を使用した。React の公開データ23ファイルも同じ Source からの生成物と一致した。

配信先は [Pages](https://santa928.github.io/tsumucode/) の deployment `8489665448`。
[元の公開確認](https://github.com/santa928/tsumucode/actions/runs/48917898308/job/150489647870)は
GitHub API の 403 で停止し、元の記録処理はスキップされた。
[別 run の再観測](https://github.com/santa928/tsumucode/actions/runs/48937028392/job/150512713174)で
同じ配信の615ファイルと18操作を確認した。[観測結果](https://github.com/santa928/tsumucode/actions/runs/48937028392/artifacts/16601048224)
の ZIP の SHA-256 は `41ea1d1dd19f07a85edcef9f4e1b406a18dd7f636ae56b1f0400bd004069fdc1`。
[記録専用の復旧処理](https://github.com/santa928/tsumucode/actions/workflows/record-deployment-8489665448.yml)は
両 run と公開先を照合し、元の Source を指す注釈付きタグ `tsumucode-app-48917898308-8489665448` を対象とする。
タグの照合結果と最終判断は [#260](https://github.com/santa928/tsumucode/issues/260) に記録する。

## 初期設計と当時の受入状況

読書リストは、配布した親にBookCardを書く、配布したBookCardを親Stateへ接続する、絞り込みと件数を仕様から追加する、の3段階で制作する。続く温度課題では表示部品とState所有者を選ぶ。既存Form/Effectの導入は残し、新しいcompose課題で本人が変更・送信・リセット処理、購読・依存配列・同じ購読の解除を書く。

型・配列・Props/Stateを既習前提とし、日本語の工程票に本人が書く箇所と有限の採点条件を示す。Hookの網羅利用や、外部同期のないクイズへのEffectは要求しない。HTTP・Server・URLの責務はNext.js側に残す。内容の参照元は既存の独自制作記録を引き継ぎ、他教材の本文や採点をコピーしていない。

既存の導入、共有WorkspaceのGuided 2工程、独立Capstoneは保持する。旧Guidedのreact-ch02-l01/l02はreact-ch03-l01/l02へ、旧Capstoneのreact-ch03-l01はreact-ch04-l01へ移動する。同IDの新目標へ旧達成を付与せず、移行定義による隔離を維持する。旧URLの意味の完全互換は保証しない。

## 検証と受入の境界

読書・温度の構造条件、固定型検査、実DOMと全操作ScenarioのANDで判定する。正当な別名・helper・Keyの記述を許容し、未使用の部品や表示につながらないState・固定表示による迂回は拒否する。通常JavaScriptの安全解析、実行ガード、上限、strict protocol、Source identityは維持する。型定義seedが一致しない場合は従来の完全型検査へ戻る。

既存のAI役割評価は、元Sourceと実際に観測した範囲を保持して再利用する。新6目標の24枠中22枠には受入原本がある。読書のreact-ch02-l03では初回判定の安全停止、Effectのreact-ch01-l11-composeでは初回自動実行の環境エラーがあり、それぞれ同じコードでの回復後成功とは区別する。原因未確定の2件は承認保留であり、この改訂のunit成功だけでは解消としない。

Formのaria-invalid実属性、現候補の保存・Reset・再試行、採点の正負・別解と型検査は技術検証の対象である。AIの操作成功や自動採点は、実人の理解・習得、ヒント未使用、一般設計能力、実務転移を証明しない。

## 公開前の接続

Python先行公開後の認証済みbaseline/predecessorに、後続React25移動と初回React工程票2行の限定差分を接続する。先行段階で消費済みの旧Python10意図を再適用しない。共通movement本文・schemaは統合担当が所有する。この文書は最終Source/Artifactの公開資格、全site gate、公開後確認、Issue closeを承認するものではない。

## 2026-11-17 再開時の統合確認

既存PR #302 の `89a2d49dfcb99ea8e417e9bd115d8505df127cc5` を再利用し、
main `72d8da768745e04090467cd000b2e99bfde0d360` を取り込む。新教材や採点器の再実装はしない。
初回Lessonの工程票と内容承認行はmainの #433/#435 と同じものを保持し、初出3 Slideも保持する。
Course入口は日本語の意味を先に示す説明と独立した下書きの説明を残し、追加される読書3段階と
温度表示の部品分けに整合させる。入口の既存Browserテストの期待文・対象regionも同期する。

旧headのPR CIはPages `42384610963`、Tailwind `42384610807`、Runtime `42384610855` が成功。
これは今回の統合候補のCI成功ではない。旧差分の読書Key修正 `7d01ac0f` も保持するが、
上記の初回安全停止・Effect初回環境エラーの原因解消や新しいUI観察とは扱わない。
クラウド環境にDockerがなく、ホストNode/npmによる代替検証は行わない。
検証専用Draft PRの既存CIで最終候補を検証し、成功まではマージしない。
共通movementの最終接続・未承認2枠・正式資格と公開は引き続き未完である。

## 2026-11-25 現行mainとの照合

PR #302 の `c5e1a99150a1387c069480e68694d1bddcfd71e5` に main
`7420471cd9d65036f585e48b634b8bf07b9edcff` を統合した。前回の
`3ca63cd0b45f4e361aed179c78308614fb02cf33` とReact教材・採点器・実行ガードが一致する。
共通クラウドのDocker Chromium 147で、前回の読書リストの公開解答106/106、
Effectの公開解答35/35と解除なし22/35を再利用した。今回のFormは空入力、再送信、
フォーム初期化、40/40合格、再読込後の保存、演習リセット後の初期コードと履歴消去を確認した。

公開Source `820f572c29d6477b722394c29349d57611931855` のコンテンツを再生成し、
正式tagのinventory digestと配信中のcatalogのSHA-256に照合した。旧クイズの
移動元と移動先3組では、8・9・8件のfixtureを含む実行・採点契約を照合した。
初回React教材の可視投影と作者用演習も公開時と同じだった。React後続段階では
この公開親に限り、初回教材の両側を公開済みの固定digestに照合して通常の同一IDの
受入判定へ渡す。以前の公開親に対する工程票の差分検査は、その当時の文言で行う。

Maker 1役がこの統合候補の読書とEffectを別の新規contextでスライドから実操作し、
公開解答・ヒントボタンを使わず自作コードで両方とも初回合格した。Effectは工程票に
購読・解除・依存配列・期待値の支援があり、外部入力の手操作は同じ自作コードの
別contextで補完した。旧2件の停止原因、支援なしの設計能力、実人による習得は
未確認のまま扱う。模擬操作の結果と正式な受入receiptの状態は区別する。

この時点で新6教材のlearner digestに対応する正式receiptは候補台帳に登録されていない。
独立照合済みの原本を実際の観測Sourceと結ぶ作業、現在の配信親からPython先行段階までの
検証可能な接続、React後続25件のactiveな移行宣言、同一候補の正式資格・配信後確認が残る。
[公開済み9コースの判断](https://github.com/santa928/tsumucode/issues/155#issuecomment-7159857392)は別途記録した。
