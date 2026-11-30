# Release notes (ru-RU)

Add one line per user-visible change under the list below. On release the workflow takes
every line added since the last published GitHub release and sends it to Google Play as the
changelog of this versionCode (500 characters per locale at most).

Keep lines short and written for users — no file names or internal refactors.

- Keeper хранит метки сайтов и их настройки в зашифрованном виде (AES-256-GCM, ключ в Android Keystore).
- Новый облик: новая иконка и тёмная/светлая темы — по системе или на выбор.
- Настраивайте язык и тему на новой вкладке «Настройки».
- Улучшено отображение интерфейса у системных панелей Android.
- Keeper теперь сообщает, если сохранённые настройки не удаётся открыть, и может восстановить их из файла настроек предыдущей версии.
- Keeper можно сохранить в файл и импортировать обратно; копия в буфер обмена нужна только для быстрого обмена.
- Keeper показывает сохранённые сайты читаемым списком вместо необработанного шифротекста.
- Подсказки тегов показывают все сохранённые сайты, а не только пять.
- Генерация для тега с версией (+1) больше не перезаписывает сохранённые настройки этого сайта.
- Каждый сохранённый сайт показывает закреплённые настройки строкой символов, с короткой легендой и фильтром для длинных списков.
