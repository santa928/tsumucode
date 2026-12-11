# React 移動の PR 事前検証

メンテナーが `React movement PR preflight` に同一リポジトリの open PR 番号と完全な HEAD SHA を指定すると、main 向けの候補について移動の根拠と教材の受入記録を検証する。手動起動時の ref は main。追加 PR をレビューして既定ブランチに収録した後に利用できる。[GitHub の workflow_dispatch 仕様](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_dispatch)

この検証器は、教材 SHA `fbabc622` を含むレビュー済みスナップショット `1ebe69f84df3a3992da8eda104498f15b15f53d9` の React 移行に限定する。別の実装や教材を対象にするときは、検証器の pin と対象範囲を改めてレビューする。

1. 開始時と結果表示直前に公開 GitHub API で、対象リポジトリ、PR の番号・状態、候補 ref と SHA、既定ブランチ・base と実行元 main の SHA を照合する。Git オブジェクトから候補と固定版の差分も調べる。
2. Docker イメージは固定版の Git archive から構築する。候補をチェックアウトせず、確定した Git blob から現行の宣言と元観測の proof を取り出す。候補の Dockerfile、スクリプト、依存は実行しない。ネットワークを使う正規の baseline 処理で実配信親を確認する。
3. 開始時の PR 照合は独立ジョブで行う。履歴取得は新しい runner で、候補の Git オブジェクトを読む前に実施する。履歴取得ジョブの権限は `contents: read` と `actions: read`。トークンを使うダウンローダーは固定版から取り出し、コード自体の SHA-256 も照合する。マウントはダウンローダーと専用の保存先だけ。GitHub が発行した4件について issuer、run、source、ID、期限、サイズ、実バイトの SHA-256 を検証する。別途保存された外側 ZIP の照合は保管側の証跡で扱う。
4. 取得した ZIP と Git 履歴は、ネットワークなし・読み取り専用ルートの別コンテナで固定版の検証器に渡す。同一ジョブの一時ディレクトリだけで処理し、キャッシュや artifact を経由しない。GitHub 上の結果には判定段階、SHA、および検証済み digest だけを出す。

`missing-original-proof` は、候補に正規の元観測が不足していることを示す。`missing-declaration` では、コミット済みの元観測を現在の配信親と照合して得た `predecessorDigest` を返す。この値と照合済みの移動元・移動先を使って宣言を作成し、新しい候補 SHA で再検証する。どちらの段階もジョブは未合格。固定版の `prepare` と `stage-content` が両方成功したときに限り `prepared-content` を返す。

この workflow はリリースの qualification、配信、承認記録を生成しない。公開時は従来の main の手順が、実配信親、履歴、対象候補を改めて検証する。

Docker 内の対象テスト

```sh
./scripts/docker-compose.sh run --rm -T app npm exec -- vitest run scripts/preflight
```
