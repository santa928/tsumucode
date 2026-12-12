# TsumuCode

TsumuCodeは、スライドで仕組みを理解し、ブラウザ上でコードを書き、プレビューと自動判定で確かめる個人・身内向けの非商用フロントエンド学習サイトです。ログインなしで静的な解説とBrowser演習をGitHub Pagesで利用できます。実Node/Nextサーバーを使う演習はローカルDockerの学習環境で実行します。

初回公開版は、完全初心者向けのHTML/CSSコースです。

- 14章、51レッスン、104スライド、45標準演習、学習時間の目安710分
- 5工程でプロフィールページを組み立てるGuided Project
- Briefから個人制作展サイトを完成させるCapstone Project
- スライドの前後移動と一覧、演習中の関連スライド見直し、段階ヒント
- 進捗と下書きへ触れず、全104スライドを自由に読めるスライド閲覧モード
- HTML/CSS編集、隔離プレビュー、構造・見た目・アクセシビリティの自動判定
- 端末内の進捗・下書き保存、JSONでの書き出しと差分確認付き読み込み
- 独立したコースをおすすめ順に並べる学習パス

## 対象者と対応環境

HTMLやCSSを初めて学ぶ人を対象にしています。スライドと進捗確認はスマートフォン、タブレット、PCで利用できます。

コード演習は、幅1024 CSS px以上かつマウスまたはトラックパッドを使えるPC向けです。小画面や編集条件を満たさない端末ではEditorとRunnerを読み込まず、スライド学習、進捗確認、完了済みコードの安全なPreview、PCへ渡す演習URLと学習データの書き出しを提供します。

Preview内を操作した後、編集権の再確認が必要な場合は、Preview更新・判定を「編集権を確認しています」と表示して待機し、確認後に実行します。別のタブへ編集権が移った場合は実行しません。

主要FlowはChromium、Firefox、WebKitで検証します。JavaScriptが無効な環境と古いブラウザは対象外です。

## 必要なもの

- Docker Desktop
- ローカルNode.js学習はDocker Server API v1.47対応が必要です（実測Engine 28.0.1）。旧APIとの自動交渉は行いません。
- Docker Compose v2
- GitHub Pagesへ公開する場合のみGitHub CLIまたはGitHubのWeb画面

Node.jsやnpmをHostへインストールする必要はありません。依存導入、開発サーバー、テスト、BuildはすべてDocker Compose内で実行します。

以降は必ず`./scripts/docker-compose.sh`を使います。このWrapperがmain checkoutとlinked worktreeを自動判定し、コンテナへ必要なGit metadataをread-onlyで渡します。

## Setupと開発サーバー

初回または依存更新後に、Dockerのnamed volumeへ固定済み依存を導入します。

```bash
./scripts/docker-compose.sh run --rm app npm ci
```

開発サーバーを起動します。

```bash
./scripts/docker-compose.sh up app
```

[http://localhost:5173/](http://localhost:5173/)を開きます。停止するときは、起動したTerminalで`Ctrl+C`を押します。

## 学習パスとコース

Homeの「今回の学習」には、初回は目安10分で見出しと背景色を変えるHTML導入、再訪時はこの端末のHTML/CSSの続きが表示されます。スマホなど演習を編集できない端末では「解説を読む」を優先します。続き位置の確認中・読込失敗時にも解説を読め、失敗時は再確認できます。

その下には、複数のコースをおすすめ順に並べる「学習パス」と自由に選べる教材棚を残しています。学習パスは順番を案内する設計図であり、各コースは独立して開始・完了できます。前のコースが未完了でもロックされず、学びたいコースから直接始められます。端末データのImport/Export・復旧操作もHome下部から利用できます。

Sourceで`published`を指定している「フロントエンド学習パス」にはHTML/CSS、JavaScript、TypeScript、React、Next.jsを収録しています。Tailwind CSSはHTML/CSS直後の選択式recommended Courseで、未開始・未完了でも後続の必須Courseへ進めます。Python基礎も独立した公開指定のCourseです。Python実践とPython OOPもSource上は`published`で、Python学習パスに含まれます。これらはSource上の状態であり、実際のデプロイ状況や各Courseの受入完了の確認とは別です。学習パスの直リンクは[`#/paths/frontend`](http://localhost:5173/#/paths/frontend)です。

JavaScriptはSourceで`published`を指定しており、安全な複数ファイル実行基盤とChapter 00〜13の52 Lessonを備えます。全202 Slideの種類別内訳はconcept170・comparison10・code21・diagram1です。54 Exerciseは標準必須46・追加Closure2・手順付き制作5・独立課題1に分かれます。`expectedTotals.standardExercises=48`は追加2件を含み、`expectedTotals.conceptSlides=202`は概念系4種類の最低枚数です。1,010分はLesson設定時間の合計で、人間の実測学習時間は未計測です。HTML/CSSを知るJavaScript初学者向けに、値・制御・データからDOM・Event・非同期へ進み、学習クイズの問題表示・回答・得点・結果・再挑戦を積み上げます。Capstoneではカテゴリ選択・進捗・Keyboard操作も扱います。この枚数・演習数で教材の十分性や実務能力を保証するものではありません。開発時は[最初のJavaScriptスライド](http://localhost:5173/#/courses/javascript/lessons/javascript-ch00-l01/slides/javascript-ch00-l01-s01)から確認できます。`draft`の教材もProduction Artifactへ含まれるため、非掲載を機密性の保証として扱いません。

[公開版の React コース](https://santa928.github.io/tsumucode/#/courses/react) は全4章・21教材です。フォームの送信や購読の解除を自分で書き、読書リストを3段階で制作した後、温度表示で部品の分け方と状態の持ち方を選びます。設定時間の合計は630分です。

2026-12-12 の配信版と公開後の確認は[React 改訂の記録](docs/quality/react-representative-revision.md)、9コースの受入範囲と制限は[横断確認の記録](docs/quality/issue-155-published-scope.md)にまとめています。

学習パスの進捗は、この端末に保存された各コースの進捗からその都度計算します。学習パス専用の進捗Recordは作らないため、既存の書き出し・読み込み形式や各コースの下書きはそのまま利用できます。

通常演習は工程と編集中ファイルを保存し、Course Mapから作業中の下書きを再開できます。再読込の前は「保存済み」を確認してください。工程位置を含むJSONは、工程復元に対応した版で読み込みます。[保存・再開の範囲と旧版への読込み制約](docs/quality/learning-resume-state.md)を参照してください。

## スライドだけ見る

外出先などで読むだけの場合は、Home先頭の「解説を読む」（PCでは「解説だけ読む」）、または教材棚の「スライドだけ見る」から目次を開きます。

閲覧モードは通常学習の進捗、再開地点、下書きを参照・更新しません。「一続きに読む」でLesson全文を読み、従来の1枚表示とも往復できます。読書専用の続き位置と「あとで試す」の印だけをこの端末・このサイトに保存し、目次の「読書の続きから」で再開します。保存できなくても本文は読めます。目次と各スライドはHash URLを再読込・共有できます。通常学習へ戻ると、Course Map以降は通常の端末保存が再開します。

[試用レッスンの目次](http://localhost:5173/#/library/pilot)では、HTML導入・JavaScript導入・Closure・DOMの4単元・clickの最初の単元を通読・1枚表示で試せます。通常の公開LibraryやJavaScript Course全体の公開状態は変えません。読書位置のURLとPC向け演習URLは別々にコピーできます。端末間、Pagesとローカル学習版の間でコードや進捗は自動同期されません。学習データの移動には通常学習のJSON書き出し・読み込みを使います。読書の印はこのJSONには含めません。

GitHub Pagesへ公開した後のHTML/CSSコースの直リンクは、[スライド目次](https://santa928.github.io/tsumucode/#/library/html-css)です。

## 学習方法

1. 初回はHomeの「見出しと背景色を変えてみる」から解説を開きます。再訪時は「HTML/CSSの続きから」で再開します。
2. 別の教材を選ぶ場合は教材棚・学習パスからコースマップを開きます。
3. スライド一覧、前後ボタン、左右矢印キーで概念を学びます。
4. PCでは手順、Editor、Preview、判定操作を固定Workspace内で見比べながらHTML/CSSを編集します。Tab／Shift+Tabで字下げし、Editorを出るときはEscapeの後にTabまたはShift+Tabを押します。
5. 演習中は「説明を見直す」から同じレッスンの説明を選び、コードと判定履歴を保ったまま確認できます。不合格時は段階ヒントや判定結果からも関連スライドを見直せます。
6. 合格後は完了画面とコースマップで進捗を確認します。

最初のHTML/CSS演習の工程票には「HTML/CSSを持ち出す」があります。クリック時点の`index.html`、`styles.css`と開き方をZIPにし、展開した`index.html`をサイト外のブラウザで開けます。この演習にインストールや開発サーバーは不要です。進捗JSONの書き出しとは別で、学習履歴・採点・自動保存は付きません。ZIP内の編集はサイトの下書きへ戻りません。対象・環境差は[ソース持ち出しの記録](docs/quality/portable-html-source.md)を参照してください。

## 現在の実行環境

HTML/CSSとDOMを使うJavaScript演習は「ブラウザで実行」と表示し、既存の隔離Previewを利用します。Closureの3演習（`javascript-ch03-l05-e01`〜`e03`）は「ブラウザで実行（Console専用）」となり、編集時に`script.js`を隔離Workerで実行します。配列・オブジェクトの変数添字と、有限のPromise・microtask処理を利用できます。HTML/CSSファイルの下書きは保持しますが、この3演習では画面描画に使いません。DOM・タイマー・外部通信・Storage・moduleには対応していません。

実行できたことと教材の合格は別です。未対応・制限停止・環境障害を採点履歴へ保存しません。編集内容と前回の成功結果は保持します。DOM操作後の例外と未捕捉Promise拒否も、判定中の観測でコード診断へ反映します。遅延処理の予算・タイマー上限による停止は採点しません。Console実行は1500ms、100件・1件4KiB・合計64KiBの出力上限を設け、停止後は新しいWorkerで再試行します。DOM側の変数添字等の制約は残ります。dom / dom-form profileの`currentTarget`は同じDocumentのElementとdispatch後のnullに対応し、非Elementの取得は未対応として採点しません。Form用の`dom-form`はnative submitと学習者のpreventDefaultを操作ごとに観測します。通信・遷移は引き続き禁止し、Ch08-l03で取消と表示を確認します。詳細は[DOM実行の境界](docs/quality/browser-dom-runtime.md)を参照してください。実行方式と確認範囲は[Browser Console設計記録](docs/quality/browser-console-runtime.md)に記載しています。

ローカルDocker学習版では、Closureのガイド練習と任意の追加練習2件を実Node.jsで実行できます。Next.jsの9教材では、説明と読書に加え、Local Docker環境で実page・限定GET/POST・Server Actionを確認できます。Pythonの入門演習はPagesでPyodide、Local Dockerで実CPythonを使います。入力・条件分岐・反復の3教材には未採点の対話練習があり、対応するPyodide環境とLocal CPythonで実行途中に1行ずつ送信できます。非対応のBrowserはその旨を表示し、事前入力を利用できます。[対応範囲・待機と中止の記録](docs/quality/python-interactive-input.md)を参照してください。ターミナルは未実装です。Pagesや読書画面からlocalhostを探索しません。実行portと任意DOM portの境界・制限は[Issue #27の設計記録](docs/quality/runtime-execution-boundary.md)に記載しています。

## ローカルNode.js学習

Dockerを起動し、リポジトリ直下で次を実行します。初回は固定Node/CPython/Chromiumイメージの取得と学習画面のbuildを行います。ホストへのNode/npm導入は不要です。

```bash
./scripts/learn.sh
```

[http://127.0.0.1:4173/](http://127.0.0.1:4173/)を開き、「ClosureをNode.jsで実行する」を選びます。`localhost`ではなくこのURLを使ってください。最初のコードを「プレビューを更新」で実行すると0、0と出力します。`score += 0`を`score += 10`に直して再実行すると10、20になります。「判定する」で教材条件を確認します。実行中は「実行を停止」で中止できます。編集だけではNodeは起動せず、下書きは従来どおり自動保存します。

対象は`javascript-ch03-l05-e01`（ガイド）、`e02`（初期化の修正）、`e03`（別の増分を持つ2つの係）です。追加練習へはClosureの最終スライドか完了画面から進めます。追加練習をしなくても、ガイド練習によるLesson完了は保持します。古い学習用controllerで「未対応」と出た場合はコードを保存し、学習モードを再起動してください。他のHTML/CSS・JavaScript演習はBrowser実行を維持します。NodeにDOMはありません。終了コード0でも教材条件を満たさなければ合格にはなりません。停止・制限到達・接続障害は不正解履歴へ保存しません。

学習用webと信頼controllerは開発用appから分離しています。**controllerだけがDocker管理socketを持ち、これはホスト管理に相当する強い権限です。** 学習コードは別の使い捨てコンテナへ渡し、非root・read-only・ネットワークなし・host mountなしで実行します。同時1件、5秒、256 MiB、PID 64、出力64 KiBが上限です。第三者の敵対コードを安全に実行する公開サービスではありません。詳細とAPI仕様は[Local Node設計・検証記録](docs/quality/local-node-runtime.md)にあります。

学習一覧の「実サーバーで見出しを変更する」では、Local専用の固定Vite Projectを
編集→保存→起動→実HTTP Preview→変更反映→判定→停止/再開できます。
`message.js` の文字列を `こんにちは、実サーバー！` に変更し、可視の見出しへ表示します。
run専用hostの4175番にPreviewを分離し、保存版と反映版が一致した時だけ固定Browserで採点します。
端末の下書き/進捗とcontrollerのSource volumeは別の保存先です。
Pages/Local間の下書き/進捗は既存の端末データJSONで移行できます。管理tokenやrunは移行しません。
手順・保存/採点の境界は[Workspace学習の契約](docs/quality/local-workspace-learning.md)、Origin、Cookie、許可経路は
[Preview境界の契約](docs/quality/local-preview-boundary.md)にあります。

「Next.jsの9教材を開く」では、実HTTP、App Router、Server/Client、データ、Form/Actionを学び、Guided ProjectとCapstoneをそれぞれ3工程で制作します。説明スライドから通常のコード演習へ進みます。
`app/page.tsx`の見出しと`app/api/question/route.ts`のquery別JSONを編集し、
保存して起動・反映した後、同じ実サーバーのpageと2つのGET応答を判定します。
Pagesでは説明と読書を提供し、Nextサーバーは起動しません。下書きと進捗は端末データJSONで移行します。
LocalのForm／Server Action教材では、固定Cookie `lesson-theme=light/dark` の保存・読取・削除だけに対応します。
同じrunのSource反映で保持し、停止・再起動した新しいrunには引き継がれません。
その他のCookie・認証・Cookieの永続保存とCookie専用採点は対象外です。
Form/Actionの練習用投稿履歴はSource反映や停止再開で初期化され、固定Cookieとは別の状態です。
Nextの固定依存・資源・CSP・採点範囲は[最初のNext Lessonの契約](docs/quality/next-first-lesson.md)、限定POSTは[Form/Actionの固定契約](docs/quality/next-form-action-boundary.md)を参照してください。

保存・Resetの確認範囲と制約は[常駐Workspace設計・検証記録](docs/quality/local-resident-workspace.md)にあります。
通常の停止・再起動・`down`はSource volumeを保持します。`down --volumes`やvolume pruneは行わないでください。

停止は起動Terminalで`Ctrl+C`、サービスと専用networkの片付けは次のコマンドです。再起動はもう一度`./scripts/learn.sh`を実行します。

```bash
./scripts/learn.sh down
```

4173番または4175番の競合で起動できない場合は、既に起動した学習モードを確認し、他の作業のサービスを勝手に停止せず競合を解消してください。Host/Originの安全確認があるためportだけを変更しないでください。Docker切断時はDockerと学習モードを起動し直して、画面の「プレビューを更新」または「判定する」で再試行します。Browserへの自動切替はありません。

PagesとLocalはOriginが異なり、IndexedDBは自動同期しません。移行元HomeからJSONを書き出し、移行先Homeで読み込み差分を確認して反映します。教材ID・進捗・下書き・採点履歴の形式は共通です。

## ローカルPython学習

同じ学習モードで「Python 値と変数の第一歩」からコード演習へ進みます。画面には「ローカル CPython 3.14.2で実行」と表示します。値・変数からModule・例外・小制作までの16 Lessonです（配信Source `820f572`、Course revision `2026-11-03.1` の構成）。「プレビューを更新」は事前入力で実出力を確認します。「練習実行」は同じrunへ1行ずつ入力し、空文字列とEOFを区別できます。練習は正誤・進捗へ反映しません。「判定する」は同じSourceを固定入力の新しい実行へ渡し、全ケースの出力と教材のコード条件を確認します。Browser版も通常Previewと採点は事前入力を使います。入力・条件分岐・反復の3教材の未採点練習は、対応するPyodide環境では途中入力を使え、非対応環境は未対応と表示します。

練習の入力要求はプログラムの申告で、本物のinput待機の証明ではありません。偽の要求で不要な入力欄が出る場合があります。要求を受けたらコンテナ全体の一時停止を確認し、累計60秒まで入力を待ちます。計算は累計5秒、全体は65秒、入力は最大16行・UTF-8で1 KiBです。入力は保存・共有されませんが、今回の出力に含まれる場合があります。終了コード0と教材の合格は別です。

固定CPythonを使い捨ての隔離コンテナで実行します。Nodeと実行枠・資源上限を共有し、停止後は子processを含めて回収します。パッケージ追加や通信は扱いません。教材の採点範囲外でも正常終了した場合、出力を表示して「未対応」と案内し、採点履歴は増やしません。構文・実行エラーはコード診断として履歴へ残します。Browserへの自動切替はありません。

PagesとLocalは別Originですが、同じ教材IDで下書き・進捗・採点履歴をJSON移送できます。固定image、API、Browserとの違い、検証範囲は[Local CPythonの契約](docs/quality/local-python-runtime.md)を参照してください。

独立したCourse「Pythonの反復とデータ処理」は、基礎のList・for・Function・例外を前提に、内包表記、Iteratorの消費、Generatorの再開、withの終了処理、型注釈・dataclass・TestのデータProjectを5教材・95分で学びます。ローカル学習画面の `#/courses/python-practice` から確認できます。Source上は公開指定でPython学習パスに含まれますが、実際の配信や受入完了の確認とは別です。入力を使わず、Previewと判定で固定データ・空のList・消費後の反復、正常時と例外時のStringIO終了処理を確認します。StringIOは各runのメモリ内だけに置き、ファイルや通信を追加しません。採点は各課題で示したコードの接続と実出力を照合します。任意のPythonプログラムの同値性は判定しません。

## 端末データ、容量、引き継ぎ

ログインとクラウド同期はありません。進捗、下書き、初回完了日時は現在のOriginのIndexedDBへ保存されます。Homeの「この端末の学習データ」から次を操作できます。

- 全コースの進捗と下書きをJSONへ書き出す
- 10 MiB以下のJSONを選び、既存データとの差分と教材更新による初期化理由を確認してから読み込む
- ブラウザへ永続保存を要求し、現在の使用量とブラウザが割り当てた上限の目安を確認する
- 端末データを明示確認後に削除する

保存上限は端末、ブラウザ、空き容量により異なります。保存に失敗した場合は最新下書きをメモリへ救済し、常設警告、再試行、緊急書き出しを表示します。警告中は「保存済み」と誤表示しません。

別端末や別Originへは自動で移りません。Repository名、Owner、Custom Domainなど公開URLを変更する前や、スマートフォンからPCへ移る前に、旧環境でJSONを書き出してください。PCではJSONを読み込み、表示された差分を確認してから反映します。

同じ演習を複数タブで開いた場合は、編集中の1タブだけがleaseを保持します。別タブから編集を引き継ぐときは、画面の明示操作で所有権を移します。

Slideは文章・コード・結果を教材の記述順に表示します。静的な出力例は実行結果と区別し、注目行と前提コードの折り畳みで読み比べられます。[3 Lessonの改訂と記法](docs/quality/issue-21-slide-examples.md)に仕様・検証範囲を記録しています。

## 教材SourceとProvenance

教材の唯一のSource of truthは各`content/<course-id>/`です。生成物を直接編集しません。以下はHTML/CSSの例です。

- `content/html-css/course.yaml`: コース構造、公開状態、教材Revision
- `content/html-css/concepts.yaml`: Conceptの前提関係、初出Slide、Project要求Level
- `content/html-css/chapters/`: 章、レッスン、演習、ルール、ヒント
- `content/html-css/slides/`: スライド本文
- `content/html-css/workspaces/`: Starter、Solution、負例Fixture
- `content/html-css/assets/`: 教材Asset
- `content/html-css/provenance.yaml`: 全SourceとAssetの由来、作成方法、公開可否
- `content/learning-paths/`: 公開コースを束ねるおすすめ学習順
- `public/generated/content/`: 開発用の未追跡生成物
- `dist/`: Production Buildの未追跡生成物

SourceやAssetを追加したら、同じ変更で`provenance.yaml`へ登録します。利用者へ配信するものは`visibility: public`、SolutionやFixtureなど品質確認専用のものは`visibility: authoring`にします。次の検査は未登録Source、hash不一致、公開Artifactへのauthoring data混入を拒否します。

```bash
./scripts/docker-compose.sh run --rm app npm run content:provenance
./scripts/docker-compose.sh run --rm app npm run content:check
```

ページ送りMetadataとConcept習得条件のcoverageは現在不足0件です。同じ不変条件はChapter別Vitest契約として`npm run check`へ含まれます。次の単独Reportは対象Lesson、Slide、Exercise、Conceptを安定した順序で詳しく確認する診断用で、不足があれば終了Code 1になります。

```bash
./scripts/docker-compose.sh run --rm app npm run content:coverage
```

### 教材量を比較する作者用の指標

全Courseを同じ定義で比較するには、参照先をCompileして集計する次の読取専用Reportを使います。生成物・教材内容・ID・URL・進捗保存は変更しません。分類できないSourceは状態が判定可能かも含めて「集計不能」と表示し、終了Code 1にします。未知の値を推測したり、0件として合算したりしません。

```bash
./scripts/docker-compose.sh run --rm app npx --no-install tsx scripts/content/reportCourseMetrics.ts
```

Reportは`published`と`draft`を分け、各Courseの対象者・前提Course・対象範囲・Lessonの到達目標を添えます。`publicationStatus`は通常の教材棚・公開学習パスへの掲載指定で、実際のデプロイ確認とは別です。草稿を含む全Courseの合計を公開教材量として扱いません。

| 指標                   | 数え方                                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 全Slide／種類別Slide   | Lessonが参照するSlideを全件、8種類の`kind`別に集計。Projectのbrief/guide本文はSlideへ換算しない                                                     |
| 概念説明Slide          | `kind=concept`のみ。内容の十分性や独立した概念数の測定ではない                                                                                      |
| legacy概念系の最低枚数 | `expectedTotals.conceptSlides`。`concept/comparison/diagram/code`合計の下限で、実数と別掲する。追加分割を許可する既存契約を維持                     |
| 標準演習               | `kind=standard`全件。`countsTowardStandardExerciseTotal=true`を既存validationが保証する                                                             |
| 標準必須／追加演習     | `completion.requiredExerciseIds`に入る標準演習／入らない標準演習。追加は標準演習の内数                                                              |
| 手順付き制作／独立課題 | `kind=guided-project`／`kind=capstone`をLesson数とExercise数で別掲。同じProjectの複数工程を作品数へ読み替えず、capstone分類を自力習得の証拠にしない |
| 時間                   | Course設定値とLesson設定合計を併記。実測学習時間は未計測。改訂作業時間やAI操作時間を学習時間に加算しない                                            |

`expectedTotals`はCourse SourceからCompilerが投影し、Full CourseとCourse Indexの双方で検証します。`conceptSlides`だけは最低枚数、章・Lesson・標準演習・制作Lesson・設定時間は実体との一致が必要です。作者Reportは宣言値と実体を分けて表示します。学習者向けLibraryの枚数は実際のSlide配列、Course Mapの章数は検証済みmetadataから読み、Home・Course Map・学習パスの時間は同じ設定値です。枚数比較だけで教材の十分性・実務能力を判断せず、到達目標や前提条件を合わせて確認してください。

## 品質ゲート

新規セッションでJavaScript教材を扱う担当は、[通常公開基準（正本）](docs/quality/javascript-normal-release-policy.md)と[3ペルソナ評価runbook](docs/quality/javascript-agent-learning-runbook.md)を確認します。教材別台帳は[`docs/quality/javascript-agent-learning.yaml`](docs/quality/javascript-agent-learning.yaml)です。runbookの`release:learning-coverage`手順で確認済み／未確認と承認された評価対象を区別します。新規・変更教材の必要な評価だけを実施し、確認済み評価・原証拠・本人checkpointと、評価対象外として残した未確認範囲は新しいセッションでも引き継ぎます。

作業中の`check`は、教材Compile、Lint、変更関連test、型検査を含むProduction Build、学習用Chunk分離を実行します。PRでは`check:ci`による全Unit/Component/Contentを維持し、変更関連検査も別途確認します。公開qualificationのunitと同じ`lint`・`test:run`、既定Vitest設定を使います。PRの成功は正式な公開資格receiptや公開実績ではなく、公開時の全件gateも引き続き必須です。教材Reviewは通常Actionsの別ステップで警告・Summaryへ記録し、承認待ちでも動作検証を進めます。通常CIの成功は教材承認を意味せず、公開前の`check:release`ではReview失敗を必ず停止条件にします。`check`のtestはGit差分とVitestのimport依存関係で選び、教材変更では動的読込のContent testも補います。依存・共通test設定の変更時は全件へ拡大します。

Python実践・Python OOPの草稿段階の専用検査と私有原本照合は、[公開前契約の記録](docs/quality/draft-course-publication-contracts.md)を参照してください。Tailwindの旧受入は[固定5教材の限定移行](docs/quality/tailwind-historical-acceptance.md)で元の範囲を保持します。技術検証の成功は公開許可とは別です。

通常Actionsのfast jobはブラウザ未導入のDocker stageを使い、pushは15分、全件unitを含むPRは30分を上限とします。PRでは別の`pr_visual` jobが同一runの静的previewを再利用し、Course mapとSlide library目次の代表3幅・6件に加え、React初回の用語・制作案内をPC/狭幅の2件で検査します。Chromium・1 worker・retry 0を維持します。公開qualificationの全件・固定Artifact・receiptは引き続き必須です。新しいpushで古い開発Runを取消し、公開Runとは待ち行列を分離します。詳しい選択基準と削除したtestは[開発中の検証方針](docs/quality/development-testing.md)に記載しています。

正式qualificationの候補Browser 4 suiteは`playwright.qualification.config.ts`で初回からtraceを記録し、失敗分だけを既存のsuite別診断Artifactへ7日間保存します。`--retries=0`、失敗exit、Chromium全件とFirefox/WebKitの対象範囲は維持します。DOM・通信・連続画像・source・添付はtraceへ収集せず、操作時刻・待機・エラーを診断します。成功時にも記録負荷は生じますが、成功traceは保存しません。`on-first-retry`はretry 0では記録自体がなく、初回失敗の診断に使えません（[Playwright trace仕様](https://playwright.dev/docs/api/class-testoptions#test-options-trace)）。

このtraceは秘密値の自動除去ではなく、操作引数・戻り値・Console・標準出力／標準エラー・ページのエラー文を含み得ます。`sources: false`でも、Editorへ渡す教材本文や`evaluate`の関数本文は操作引数として残る場合があります。対象はfreshなBrowser contextと固定教材・合成入力を使う候補suiteだけです。実利用者の進捗・下書き・認証・秘密値を入力せず、学習データ移行、Native、公開後操作、性能計測にはこの設定を拡大しません。診断は資格receiptや公開Artifactへ含めず、既存の許可された診断保存先でだけ扱います。強制終了やrunner喪失ではtraceを回収できない場合があります。

2026-11-07に固定Playwright 1.61.1で次を確認しました。

- Browserを起動しないfocused 38件、変更箇所Lint・型検査・整形が成功。設定継承、対象suite、記録と保存の境界に対する独立レビューは修正必須の指摘なし。
- Chromium／Firefox／WebKitで合成ページの成功・assert失敗・timeoutを旧新設定で比較し、18件すべてが期待した状態になった。旧設定のtraceは0、新設定は成功分を破棄し、失敗6件だけ各4,341〜4,575 bytesを保存した。DOM・通信ヘッダー／本文・Cookie・添付の合成マーカーは含まれず、Console・標準出力／標準エラー・待機箇所は残った。
- 旧新configの一覧1,881件（Chromium 1,761／Firefox 60／WebKit 60）でID・期待状態・注釈が一致。合成ページの時間は各1標本で実行順の影響があるため、記録負荷の純増量やp95の証拠にはしない。最初のFirefox起動はコンテナsandbox権限エラーで失敗しており、既存の成功済み起動条件へ揃えた後の有効な測定と区別する。これらは正式qualificationや製品操作全件の成功を代替しない。

```bash
./scripts/docker-compose.sh run --rm app npm run check
./scripts/docker-compose.sh run --rm app npm run format:check
```

未検証の変更は、公開されるcommitと差分に秘密情報・非公開資料が含まれないことを確認したうえで、検証専用のDraft PRに限りpushできます。Draftであっても公開リポジトリの内容は公開されます。未検証の変更をmainへ直接pushしたり、Draftを解除してマージ・公開したりしません。

マージ前に、最終HEADとbase、それらに対応する仮mergeのSHA/treeを固定し、GitHub-hostedの隔離環境・固定Node/依存関係でprovenance、型、Lint、必要なテスト・build・変更面のBrowser確認を完了します。実行対象と結果を同じ候補に結び、skip・失敗・OOM・signal終了やSource/base変更を成功として扱いません。独立レビューと教材ごとの受入も別途必要です。branch protectionでの強制を前提とせず、各結果と最新のHEAD/baseをマージ前に確認します。PR CIの成功は正式資格や公開成功を意味しません。

ローカルで確認できる場合は、変更をcommitしたcleanなcheckoutで、PRのbase SHAを指定して従来の`check:prepush`を実行できます。固定Node/直接依存とprovenance、型、既存の`check`、実行前後のHEAD/tree/baseを確認する検証であり、結果が未完でも上記の検証専用Draft PRへpushできます。

低速・少メモリの作者検証環境で、実教材準備が既定のUnit用wall-clock枠を超える場合だけ、`TSUMUCODE_TEST_BUDGET_PROFILE=constrained` を明示できます。未指定時のVitest既定値と通常CIは変えません。この固定プロファイルは作者側testを20秒・準備hookを60秒にし、各caseの明示期限、学習者Runnerの計算/待機/回収上限、性能のassertion、対象選択と検査内容は維持します。使用した環境・profile・HEADを検証記録に残し、性能合格や実人観察へ読み替えません。Composeでは `-e TSUMUCODE_TEST_BUDGET_PROFILE=constrained` を渡します。

```bash
./scripts/docker-compose.sh run --rm -e BASE_PATH=/tsumucode/ app npm run check:prepush -- <baseの40文字SHA>
```

資源を限る場合は`-e TSUMUCODE_TEST_MAX_WORKERS=1`でtestの並列数だけを下げられます。選択した各testの期待値と失敗条件は維持し、PR CIでは別途全件を実行します。Docker内でメモリとCPUの上限を設け、同時に別の重い検証を起動しません。型検査は既存のapp/tools両projectを別processで実行し、Lintもsrc・scripts・tests・残りの全件を別processに分け、checkerのメモリを持ち越しません。対象・設定は減らしません。Lintは同じESLint設定で選ばれる全ファイルを64件ずつ直列実行し、一括実行時のメモリ集中を避けます。失敗したbatchがあれば後続へ進まず全体を失敗にします。成功出力のcommit/tree/base/lock hashと実コマンド・上限・exitを保存し、その後HEAD・base・環境・検証条件が変わった場合は必要な検証をやり直します。ローカル検証を省略した場合も、同一候補の型・Lintと必要な検査がGitHub上で成功するまでマージしません。

正式公開候補の確定後は、同じ入口へ`--release`を加え、教材承認と全Unit/Component/Contentを含む既存`check:release`を先に通します。実CLIの`release:target`も、workflowと同じCourse/Source/workflow-headと生成済み教材で解決を確認します。これらの成功はBrowser・性能・公開成功を意味しません。正式qualityではその同じ候補のBrowser/性能・出力集約を一度実行し、既存証拠はSource・生成物hash・検査条件が一致する範囲だけ再利用します。公開後の配信物と実操作確認も別に行います。

明示deployの`check:release`では教材Reviewと全Unit/Component/Content testを実行します。Chromiumの機能E2Eと代表画像比較、Firefox/WebKitの代表cross-browser smoke、固定演習の実ブラウザ性能、配信量、Lighthouse Mobileもこの公開Runで実行します。重複する画像比較17ケースは`npm run test:visual:extended`で対象変更時に明示実行します。画像比較の自動retryは行いません。Runtime、Security、Browser互換性へ触れた変更では、作業中に変更面の代表Browser検証を追加します。

公開Runは同じProduction buildのbundle容量/manifest/subpathとStatic Artifactを先に検査し、成功後にBrowser E2E・操作性能・Lighthouseへ進みます。単独の`test:performance`もbundle検査を先に行います。静的検査済みの公開Runでは`test:performance:browser`で重複を避けます。

```bash
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run build
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run test:bundle
./scripts/docker-compose.sh run --rm app npm run release:check -- --course-id html-css
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run test:e2e
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run test:performance:browser
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run test:lighthouse
```

主な性能予算はLCP 2,500 ms以下、CLS 0.1以下、主要操作200 ms以下、Preview p95 500 ms以下、HTML/CSS判定p95 300 ms以下、下書き永続化500 ms以下です。JavaScript縦切りは初回Preview p95 500 ms以下、再Preview p95 250 ms以下、通常判定p95 1,000 ms以下、標準Scenario p95 1,500 ms以下、Guided累積判定p95 3,000 ms以下、JavaScript固有incremental lazy graph gzip 180,000 bytes以下を別Gateで測定します。Home初期JavaScriptはgzip 256,000 bytes以下とし、Editor、Analyzer、Runner、ValidatorをHomeやSlideで読み込みません。教材配信はCatalog v3 gzip 20,480 bytes、Course Index 40,960 bytes、各Lesson Manifest 12,288 bytes、route map追加分8,192 bytesを上限にします。予算の完全な固定値は`content/html-css/performance.yaml`、`content/javascript/performance.yaml`と独立固定テストで管理します。

Home初期JSの過去版比増分20,480 bytesは警告値です。絶対上限256,000 bytesや実測性能の条件は必須のまま維持します。検証範囲・任意画像の対応表・再検証条件は[開発中の検証方針](docs/quality/development-testing.md)を参照してください。

アクセシビリティは、意味のあるLandmarkと見出し、本文スキップ、Keyboard操作、Focus管理、CodeMirrorからの脱出、Reduced Motion、320 CSS px reflow、200%/400% Zoom、WCAG A/AAのaxe検査を対象にします。自動検査に加え、Keyboard／Zoom／Reflowの実機結果を`docs/quality/a11y-manual.md`へ記録します。VoiceOverの手動実機確認は初回Release対象外で、対応済みとは主張しません。

## GitHub Pages相当のSubpath確認

`repository-name`を公開先Repository名へ置き換えます。

```bash
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run build
./scripts/docker-compose.sh run --rm -e BASE_PATH=/repository-name/ app npm run smoke:subpath
```

Smokeは、HTMLが参照する初期Asset、教材Catalog v3、Course Index、Lesson Manifest、Viteの静的import、安全な相対Path、Service Worker不在、配信容量を検証します。Course mapではIndexまで、Slideでは現在Lessonだけを取得するため、51 Lesson全体を初期表示で配信しません。このコマンドだけでは公開しません。

## GitHub Pagesへの公開

現在の公開入口は[Pages workflow](.github/workflows/pages.yml)です。手動配信は`main`の`candidate`に限り、`source_sha`は空欄またはそのRunのSHAを指定します。Run開始時の一致だけで後続の最新性は保証されず、資格時にも現在の`main`を照合します。`course_id`は旧入口との互換入力で、現行方式は教材一覧から対象を選びます。`migration_checks`と`deploy`は同時に指定できず、`beta`・旧版への復旧はこの入口では扱いません。

通常CIの成功は正式資格・配信・配信後確認の成功を意味しません。現行方式では同一Runの資格、配信親の照合、配信後確認を含む既存Gateを維持し、失敗や未確認を成功に読み替えません。署名付き証明方式は承認済みの別途検討中の案で、現行workflowの必須条件としては接続されていません。

### 旧方式の手順と履歴

以下の`course_id`別のdispatch、`beta`、旧Report／`--promote`の手順は当時の記録で、現行のPages workflowにそのまま使う操作例ではありません。教材受入と過去の検証範囲は元の記録として保持します。

公開は`main`へのpushだけでは始まりません。HTML/CSSは既存5品質記録と`docs/quality/release-approval.yaml`、JavaScriptはJS専用7記録と`docs/quality/javascript-release-approval.yaml`へ対象を固定します。JSの全52 Lesson（46 standard・5 Guided・1 Capstone、14章・4 Phase、1,010分）の教材評価は、新規・未確認Lessonだけ独立3役で一度実施し、確認済みは保持します。実在初心者・自然な誤解頻度・物理実機の証明ではありません。HTML/CSSは別の5 Checkpointを維持し、2026-10-14に承認された独立computer useによる代替受入を使えます。方式と記録条件は[観察runbook](docs/quality/novice-observation-runbook.md)を参照してください。実証前の記録はdraftです。

dispatch直前に最新main SHAを固定し、承認済みProduct commit P以降に品質記録・literal履歴以外のProduct変更がないworkflow head Mを確認します。`source_sha`はP、RunのheadはMへ結びます。自分のcommit SHAを同じcommit内の記録へ埋めません。`github-pages`の既存保護はmain限定で、2026-10-02確認時はrequired reviewer未設定です。Environment通過を記録し、取得していない独立Environment人承認を主張しません。

```bash
gh workflow run "TsumuCode Pages" --ref main -f course_id=javascript -f source_sha=<40文字の承認済みProduct_SHA> -f release_mode=candidate -f deploy=true
```

`course_id`は`html-css`または`javascript`に限定し、選択で全site品質・閾値・Action pin・permissionsを減らしません。Source SHA、全canonical `dist/` digest、選択Course/Public Provenance hash、Chromium全E2E、Firefox/WebKit代表smoke、a11y、Security、Performance、静的Artifactを結び付けます。JSでも既存HTML continuityをquality-onlyで検査します。公開後はEnvironment通過、同じRunのActions Report、annotated tag、公開URLを実確認し、HTMLは`docs/quality/post-deploy/<revision>.yaml`、JSは`docs/quality/post-deploy/javascript/<revision>.yaml`へ記録してから履歴へ追記します。JSでは開始・再開・採点・保存・Export・別状態Importも個別に観測します。

JSの教材別評価は観測時の元Sourceと原証拠を保持し、全体commit/hash・test・設定・容量変更や新規セッションを理由に全コース再学習しません。可視教材内容が変わった場合は対象Lessonだけ未確認へ戻します。Docker内の`release:input -- --source-sha <固定SHA> --output <新規path>`は公開入力監査のmanifestを保存し、原本を上書きしません。最終候補のHome・Path・Library・直接開始・途中再開smokeは公開担当が一度実施し、現在のP/Dfinalへ別に結びます。private原本は公開せず、原report/操作証拠digestと独立原本照合reviewを固定します。詳細は[教材別台帳と公開binding](docs/quality/javascript-agent-learning-runbook.md#台帳と公開binding)を参照してください。

S/Pの候補観測は公開前の実loopback HTTP URLを記録します。`inputValidity`の`draftCandidate`と`finalCandidate`へroot観測のrun/source/D/config/helper/原証拠hashを別々に固定し、最終smokeの`candidateRunId`/URLを照合します。root観測原本の独立照合も必要です。未配信Pを本番HTTPS観測済みとして記録しません。公開後は従来のPages HTTPS/Run/Artifact/実操作記録を要求します。

学習入力scope v2は実`compose.yaml`/`compose.learning.yaml`/Dockerfile/実行helper/固定検証設定と追加・削除も含めます。JSのP→M/candidate除外/promotion/workflowは、選択JSの7記録・approval・history・対象revisionのpostdeployという同じliteral集合へ結合します。合成bundle更新はpromotionだけに限定し、Product hashの元bundle overrideで検査します。未登録`docs/quality/`、他Course、私有raw log、`docs/superpowers/`はJSの除外にしません。HTML旧契約は維持します。

身内向けβは、mainのSHAを指定して正式候補と同じ公開前gateを通したうえで、次のように明示dispatchします。

```bash
SOURCE_SHA="$(git rev-parse origin/main)"
gh workflow run "TsumuCode Pages" --ref main -f course_id=html-css -f source_sha="$SOURCE_SHA" -f release_mode=beta -f deploy=true
```

βでは初心者全コースを観察済みとは主張せず、正式Releaseのtagや公開台帳は作成しません。

初回のJS通常公開履歴は`content/javascript/release-history.yaml`の`releases: []`から始めます。旧βは登録済みの通常Releaseやrollback先へ移しません。合成進捗bundleは移行用の検証データで、純粋Serviceの検査成功を実IndexedDBの移行・dated backup・実学習の成功へ読み替えません。

公開履歴は元Runの`release-report-<source SHA>` Artifactを用い、選択Courseの`content/<course_id>/release-history.yaml`へ承認済みcandidateを1件だけ移します。Quality/Report Artifact ID/digest、workflow head/run/attempt、公開URL、JSの元S/Ddraft/input hashを記録し、次candidateはbindingとIDを空にしたdraftへ戻します。rollbackは同じCourseの登録済みReleaseだけを選び、未登録βや別Courseを使いません。両Courseのtag unionとCourse別chainを検査し、未知/重複tagは停止します。

```bash
git fetch --tags
gh run download <run ID> -n release-report-<source SHA> --dir .release-evidence
./scripts/docker-compose.sh run --rm app npm run release:continuity -- --course-id javascript --promote --report /workspace/.release-evidence/release-report.md
```

`--promote`は、Deployに使ったworkflow headの台帳から既存Release prefixが変わっていないこと、追記が1件だけであること、承認source以降にProduct差分がないこと、全tagがannotated tagで正しいcommitを指すこと、tag message・Release Report・Quality/Report Artifact・公開URLが完全一致することを検証します。さらにrevision別の公開後記録が同じrevision、source、workflow head、run/attempt、Report Artifact、公開URLへ結び付き、共通4項目すべて`passed`で、JSでは開始・再開・採点・保存・Export・別状態Importの6実操作も`passed`であり、そのpath/hashが公開台帳と一致することを必須にします。公開後も`release:continuity`が全Releaseの記録hashを再検証します。

tag ref作成後の通信断などでRunだけが失敗表示になった場合、Workflow全体を再実行して新しい`run_attempt`やArtifactを既存tagへ結び直してはいけません。元Runの`release-report-<source SHA>`を取得し、tag message・Report・公開URLを照合してrevision別の公開後記録を作成し、その元Run evidenceから`--promote`します。既存tagを検出したRunは成功扱いにせず停止します。

## 非対象

次の3段落はTypeScript教材の草稿段階における開発記録です。「未完了」とした公開登録・Path掲載は当時の状態であり、現在のSource指定は上記の学習パスの説明を参照してください。

TypeScriptコースの準備として、実コンパイラ・停止可能な専用Worker・既存JavaScript安全解析・隔離プレビュー・動作採点をつなぐ[型検査境界の技術実証](docs/quality/typescript-compiler-boundary.md)を追加しています。型検査失敗は未実行・未採点として区別し、元TSと実行結果を照合します。検証用TS教材を実演習画面へ読み込み、Console・修正後の採点・元コードの保存/再読込まで確認しました。[型注釈1課題の採点契約](docs/quality/typescript-annotation-grading-contract.md)では、元TSの明示的なnumber注釈と実Consoleの結果を両方確認します。TSコースの教材全体・残りの型習得要件・公開登録は未完了です。

[型推論1課題の採点契約](docs/quality/typescript-inference-grading-contract.md)では、注釈なしのletから推論された数値型と実Consoleを両方確認し、明示注釈の課題とは専用profileで区別します。`content/typescript`に15Lesson・60枚・320分のdraft Courseを登録し、型推論→型注釈→型消去・実行時失敗→Question/interface→状態のunionと絞り込み→optional値→関数型・generic・readonly→DOMとEvent→unknownの実検証→非同期と失敗処理→同じクイズの段階制作の順序と用語の初出を統合しています。型消去の課題は動作条件、Questionは[有限なinterface型条件と動作の両方](docs/quality/typescript-question-interface-grading-contract.md)、union/optionalの2課題は[分岐で読む値と実出力](docs/quality/typescript-conditional-grading-contract.md)を判定します。再利用の3課題は[関数型・入出力の型関係・readonlyと実出力](docs/quality/typescript-reusable-grading-contract.md)、境界の3課題は[対象・unknown・非同期の型条件と実DOM操作](docs/quality/typescript-boundary-grading-contract.md)を確認します。type aliasも形に名前を付けられると説明し、個々の演習条件と一般のTypeScriptを区別します。[初回2Lesson](docs/quality/typescript-draft-course-integration.md)・[#109](docs/quality/issue-109-type-erasure-integration.md)・[#110](docs/quality/issue-110-question-interface-integration.md)の記録を保持し、制作の3工程は[型と実クイズ操作の固定契約](docs/quality/typescript-quiz-project-grading-contract.md)で積み上げます。Home/Pathへの掲載と公開受入は未完了です。

[型消去と実行時失敗の次教材原稿](docs/quality/typescript-ch01-l03-draft/AUTHORING.md)は、型注釈が生成JSから消えることと、型が通ってもthrowで実行が止まることを4枚・15分・9Fixtureで扱います。動作課題としてConsoleを判定し、型注釈の有無は採点条件にしていません。独立内容レビューと通常Courseへの登録は未完了です。

- 初回公開版でのJavaScript、TypeScript、Reactコース
- ログイン、Backend、Cloud DB、端末間の自動同期
- スマートフォン上でのコード編集
- 利用者コードからの外部Network、Storage、親画面操作
- Progateの教材、課題、UI、名称、ロゴ、キャラクターの複製や互換性

## 独立制作と権利方針

TsumuCodeは個人・身内向けに制作した非商用の独立学習サイトです。教材・課題・UI・画像資産は独自制作し、他社サービスの名称、ロゴ、キャラクター、教材、画面資産を流用しません。この説明は学習画面の限られた表示領域を消費しないようRepository文書で管理します。

## 予測と任意の追加練習

HTML/CSS導入とClosureの一部スライドには「考えてみよう」があります。「答えと理由を見る」を開く前に結果を予測し、理由を照合します。開閉は演習合格や習得率として保存しません。Closureは既存ガイドに加え、毎回初期化されるコードの修正と、増分が異なる2つの係を使う任意練習を選べます。承認済みの代替観察と未確認範囲は[パイロット記録](docs/quality/issue-23-learning-practice.md)に記載しています。
