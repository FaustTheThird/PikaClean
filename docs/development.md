# Разработка и проверка

[Рабочий каталог расширения](../extension/) загружается в Chrome как распакованное расширение Manifest V3. При создании ZIP поместите содержимое этого каталога в корень архива. Проверьте, что при открытии ZIP сразу виден `manifest.json`.

## Локальная проверка

Для базовых тестов используется Node.js 22. Запускайте команды из корня репозитория.

```sh
node --test tests/rules.test.cjs tests/filters.test.cjs tests/audit.cjs tests/media-worker.cjs tests/media-history.cjs tests/media-hls.cjs tests/media-segments.cjs
```

Браузерные тесты используют Playwright и Chromium во временном профиле. Установите Playwright в отдельный каталог для тестов, чтобы не менять зависимости сборки.

```sh
npm install --prefix tests --no-save --no-package-lock playwright@1.62.1
node tests/node_modules/playwright/cli.js install chromium
node tests/extension.cjs
node tests/center.cjs
node tests/thousand.cjs
```

[Тестовая страница](../demo/index.html) содержит вымышленные данные. Разметка и иллюстрация служат для локальной проверки интерфейса. Запросы к Пикабу в браузерных тестах заменены ответами из тестовых данных. Скриншоты пишутся в локальный каталог `verification/`.

Для проверки сборки MP4 добавьте FFmpeg и ffprobe в PATH. Тесты генерируют короткие ролики, проверяют звук, порядок кадров и перемотку, а также отказ при пропущенных фрагментах.

```sh
node tests/media-fast-post.cjs
node tests/media-remux.cjs
```

Набор проверок не гарантирует совместимость со всеми версиями разметки сайта и реальными видеоплеерами.

## Сборка обработчика MP4

Готовый [обработчик](../extension/media-remux.js) входит в расширение. Его [исходный файл](../tooling/remux-entry.js) и зафиксированные версии зависимостей лежат в `tooling/`. Для повторной сборки выполните команды из корня репозитория.

```sh
cd tooling
npm ci --ignore-scripts --no-audit --no-fund
node build.cjs
```

Использована библиотека [Mediabunny 1.66.8](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz). Исходный код библиотеки доступен по ссылке. Текст [Mozilla Public License 2.0](../extension/MEDIABUNNY-LICENSE.txt) включён в расширение.
