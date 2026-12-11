import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { readStoredProgress, waitForDraftSaved } from '../e2e/helpers/progress';
import { testServerUrl } from '../e2e/helpers/testBasePath';
import { expectStoredViewedSlide } from '../e2e/helpers/releaseCourse';

for (const suffix of ['06', '11']) {
  const lesson = `react-ch01-l${suffix}-compose`;
  const exercise = `${lesson}-e01`;
  const root = `content/react/chapters/react-ch01/lessons/${lesson}/exercises/${exercise}`;
  test(`${lesson}の未実装診断から本人の編集・判定・保存・再表示へ進める`, async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const slide = `${lesson}-s01`;
    await page.goto(`${testServerUrl()}#/courses/react/lessons/${lesson}/slides/${slide}`);
    await expectStoredViewedSlide(page, lesson, slide);
    if (suffix === '11') {
      await expect(page.getByText(/書き方を見直すには/u)).toContainText(
        '外部入力をEffectで同期しcleanupする',
      );
      await page.getByRole('link', { name: 'コースマップへ戻る' }).click();
      await page.getByRole('link', { name: /外部入力をEffectで同期しcleanupする/u }).click();
      await expect(page.locator('pre')).toContainText('useEffect(() => {');
      await expect(page.locator('pre')).toContainText('}, [target]);');
      await page.getByRole('link', { name: /次のスライドへ/u }).click();
      await expect(page.locator('pre')).toContainText('return stop;');
    }
    const route = `${testServerUrl()}#/courses/react/lessons/${lesson}/exercises/${exercise}`;
    await page.goto(route);
    await expect(page.getByText(/処理は未実装/u).first()).toBeVisible();
    const instructions = page.getByRole('region', { name: '演習の手順', exact: true });
    if (suffix === '06') {
      await expect(instructions).toContainText('attemptedはfalse');
      await expect(instructions).toContainText('名前を入力してください');
      await expect(instructions).toContainText('aria-invalid');
    } else {
      await expect(instructions).toContainText('空文字列で始まるState');
      await expect(instructions).toContainText('対象を切り替えたとき');
      await expect(instructions).toContainText('cleanup');
      await expect(instructions).toContainText('1枚目と2枚目');
    }
    await instructions.getByRole('button', { name: /^手順 2：/u }).click();
    await expect(instructions).toContainText(suffix === '06' ? 'currentTarget.value' : '購読中0');
    await instructions.getByRole('button', { name: /^手順 1：/u }).click();
    await page.getByRole('button', { name: 'プレビューを更新', exact: true }).click();
    const typeError = page.getByText('型を確認してください。まだ実行・採点していません。', {
      exact: true,
    });
    const source = await readFile(`${root}/solution/components.tsx`, 'utf8');
    const editor = page.getByRole('textbox', {
      name: 'components.tsx のコードエディター',
      exact: true,
    });
    const starterStatus = page.getByRole('status').filter({ hasText: '手順1から始めましょう' });
    await expect(starterStatus).toBeVisible();
    await expect(typeError).toHaveCount(0);
    const diagnostics = page.getByRole('list', { name: 'コード診断' });
    await expect(diagnostics.getByRole('listitem')).toHaveCount(0);
    if (suffix === '11') {
      await page.getByRole('button', { name: 'プレビューを広く表示', exact: true }).click();
      await page.getByRole('button', { name: 'プレビューを更新', exact: true }).click();
      await expect(starterStatus).toContainText('編集画面に戻す');
      await page.getByRole('button', { name: '編集画面に戻す', exact: true }).click();
      await expect(starterStatus).toHaveCount(1);
      await editor.fill((await readFile(`${root}/starter/components.tsx`, 'utf8')) + '\n// メモ');
      await page.getByRole('button', { name: 'プレビューを更新', exact: true }).click();
      await expect(page.getByRole('status').filter({ hasText: '課題の手順' })).toBeVisible();
      await expect(diagnostics).toContainText('State');
      await editor.fill(source.replace('return stop;', 'stop();'));
      await page.getByRole('button', { name: 'プレビューを更新', exact: true }).click();
      await expect(diagnostics).toContainText('その場で呼んでいます');
      await expect(
        page.getByRole('status').filter({ hasText: '購読を解除する手順を確認' }),
      ).toBeVisible();
      await expect(typeError).toHaveCount(0);
      await editor.fill(source.replace('<section>', '<section aria-live="loud">'));
      await page.getByRole('button', { name: 'プレビューを更新', exact: true }).click();
      await expect(diagnostics).toContainText('loud');
      await expect(typeError).toBeVisible();
    }
    await page.getByRole('tab', { name: 'components.tsx', exact: true }).click();
    await editor.focus();
    await editor.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await page.keyboard.insertText(source);
    await expect
      .poll(
        async () =>
          (await readStoredProgress(page)).drafts.find((row) => row['workspaceId'] === exercise)?.[
            'files'
          ],
      )
      .toMatchObject({ 'components.tsx': source });
    await waitForDraftSaved(page);
    if (suffix === '06') {
      const preview = page.frameLocator('iframe[title="Reactコードのプレビュー"]');
      const input = preview.getByRole('textbox', { name: '名前', exact: true });
      await expect(input).toHaveAttribute('aria-invalid', 'false');
      await input.fill('   ');
      await input.press('Enter');
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(preview.getByRole('status')).toHaveText('名前を入力してください');
      await input.fill('  みお  ');
      await expect(input).toHaveAttribute('aria-invalid', 'false');
      await input.press('Enter');
      await expect(preview.getByRole('status')).toHaveText('送信を受け付けました');
      await preview.getByRole('button', { name: 'やり直し', exact: true }).click();
      await expect(input).toHaveValue('');
      await expect(input).toHaveAttribute('aria-invalid', 'false');
      await expect(preview.getByRole('status')).toHaveText('入力中');
    }
    await page.screenshot({ path: info.outputPath(`${lesson}-preview.png`), fullPage: true });
    await page.getByRole('button', { name: '判定する', exact: true }).click();
    await expect(page.getByTestId('learning-completion')).toBeVisible({ timeout: 60_000 });
    const before = (await readStoredProgress(page)).drafts.find(
      (row) => row['workspaceId'] === exercise,
    );
    expect(Object.keys(before?.['lastPassingSnapshots'] as object)).toContain(exercise);
    await page.reload();
    await expect(page.getByTestId('learning-completion')).toBeVisible();
    // 完成画面の再読込後、保存済みの演習URLを開き直す。
    await page.goto(route);
    await expect(page.getByRole('tab', { name: 'components.tsx', exact: true })).toBeVisible();
    const after = (await readStoredProgress(page)).drafts.find(
      (row) => row['workspaceId'] === exercise,
    );
    expect(after?.['files']).toEqual(before?.['files']);
    expect(after?.['lastPassingSnapshots']).toEqual(before?.['lastPassingSnapshots']);
    await page.getByRole('button', { name: '判定する', exact: true }).click();
    await expect(page.getByTestId('learning-completion')).toBeVisible({ timeout: 60_000 });
  });
}

test('Effectの初回通知が遅れてcommitされても実際の文字数を採点する', async ({ page }) => {
  test.setTimeout(120_000);
  const lesson = 'react-ch01-l11-compose';
  const exercise = lesson + '-e01';
  const root = 'content/react/chapters/react-ch01/lessons/' + lesson + '/exercises/' + exercise;
  // 合成入力のpreview内だけで、React schedulerの次のタスクが採点要求より遅い順序を作る。
  await page.addInitScript(() => {
    if (window === window.top) return;
    const preview: Window = window;
    const schedule = preview.setTimeout.bind(preview);
    preview.setTimeout = (callback: TimerHandler, delay?: number, ...args: unknown[]) =>
      schedule(callback, (delay ?? 0) === 0 ? 120 : delay, ...args);
  });
  const slide = lesson + '-s01';
  await page.goto(testServerUrl() + '#/courses/react/lessons/' + lesson + '/slides/' + slide);
  await expectStoredViewedSlide(page, lesson, slide);
  await page.goto(testServerUrl() + '#/courses/react/lessons/' + lesson + '/exercises/' + exercise);
  const editor = page.getByRole('textbox', { name: 'components.tsx のコードエディター' });
  const grade = page.getByRole('button', { name: '判定する', exact: true });
  const fixedLength = await readFile(root + '/fixtures/fixed-length.tsx', 'utf8');
  await editor.fill(fixedLength.replace('{3}', '{2}'));
  await grade.click();
  const result = page.getByRole('dialog', { name: '判定結果' });
  await expect(result).toBeVisible({ timeout: 45_000 });
  await expect(result).toContainText('初期の文字数');
  await expect(result).toContainText('[desktop-1280] 2');
  await result.getByRole('button', { name: '閉じる', exact: true }).click();
  await editor.fill(await readFile(root + '/solution/components.tsx', 'utf8'));
  await grade.click();
  await expect(page.getByTestId('learning-completion')).toBeVisible({ timeout: 45_000 });
});
