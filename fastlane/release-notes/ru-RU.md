# Release notes (ru-RU)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published release and sends it to Google Play as the
changelog of this versionCode. Google Play allows 500 characters per locale, so the whole
list of unreleased lines has to fit that budget: consolidate lines instead of appending.

Keep lines short and written for users — no file names or internal refactors.

- Keeper хранит метки сайтов и их настройки в зашифрованном виде (AES-256-GCM, ключ в Android Keystore).
- Новый облик: новая иконка и тёмная/светлая темы — по системе или на выбор.
- Настраивайте язык и тему на новой вкладке «Настройки».
- Улучшено отображение интерфейса у системных панелей Android.
- Сайты и подсказки снова загружаются: прошлая сборка не открывала keeper.
- Сгенерированный пароль снова копируется, а кнопка рядом с полем копирует его.
- Сайты показываются читаемым списком, подсказки тегов — все сайты, а не пять.
- Каждый сайт показывает настройки строкой символов с легендой и фильтром.
- Keeper сообщает, если настройки не удаётся открыть, и может их восстановить.
- Экранный диктор описывает настройки словами; контраст светлой темы улучшен.
- Записи Keeper открываются в Генераторе для правки; смахивание влево удаляет их с отменой.
- Keeper хранит резервные копии с датой и восстанавливает их; перед импортом просит экспорт.
