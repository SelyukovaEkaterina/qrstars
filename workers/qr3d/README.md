# Воркер 3D-роликов

Собирает 3D-ролики для тех, чей браузер не умеет WebGPU. Сам ходит за заданиями в `app.qrstars.ru`, поэтому работает за домашним роутером: белый IP и открытые порты не нужны. Пока воркер выключен, сайт серверный рендер не предлагает.

## Установка на N150 (Ubuntu 24.04)

Правила домашнего сервера: не трогать юниты `hs-*`, `immich_*` и чужие папки, перезагрузка — только с согласия владельца. Туннель к VPS не нужен, хватает исходящего HTTPS.

1. **Ядро** — готово 2026-12-23: `linux-generic-hwe-24.04`, 7.0.0-56 (6.8 не знало видеоядро `8086:46d4`). `/dev/dri` есть, Mesa 25.2.8. Старое 6.8.0-155 осталось в меню GRUB.
2. **Пользователь и код** — `qr3d` и `/opt/qr3d-worker` созданы для замера, код там скопирован, клона с deploy key ещё нет. `sudo apt install ffmpeg`, `sudo useradd -m -s /bin/bash -G render,video qr3d`, `sudo install -d -o qr3d -g qr3d /opt/qr3d-worker`. Клон репозитория с read-only deploy key, затем `cd workers/qr3d && npm ci`.
3. **Замер.** `npx tsx render.mts /tmp/test.mp4 studio vk`. На 2026-12-23, квадрат 720p: studio 8 мин 36 с, glass 20 мин 5 с. Служба считает с 24 пробами вместо 64 (`LIGHT` в `worker.mts`), по расчёту 4 и 9 минут. Отключение проверок границ в Dawn скорости не дало.
4. **Служба** `/etc/systemd/system/qr3d-worker.service`:

```ini
[Unit]
Description=QrStars: 3D-ролики
Wants=network-online.target
After=network-online.target
[Service]
User=qr3d
WorkingDirectory=/opt/qr3d-worker/workers/qr3d
EnvironmentFile=/etc/qr3d-worker.env
ExecStart=/usr/bin/env npx tsx worker.mts
Restart=on-failure
RestartSec=30
Nice=10
CPUWeight=20
IOWeight=20
MemoryMax=2G
OOMScoreAdjust=300
[Install]
WantedBy=multi-user.target
```

В `/etc/qr3d-worker.env` (root, 600): `QR3D_WORKER_SECRET=…`, то же значение в `/opt/qrstars/.env` на VPS. Адрес приложения меняется через `QR3D_API`.

Откат: `sudo systemctl disable --now qr3d-worker` (если служба уже стоит), `sudo userdel -r qr3d`, `sudo rm -rf /opt/qr3d-worker /etc/qr3d-worker.env /etc/systemd/system/qr3d-worker.service`.

## Скрипты

- `render.mts` — ролик без очереди.
- `still.mts` — кадры PNG по стилям и значкам.
- `vision.swift` — проверка чтения декодером Apple (macOS): `swiftc -O vision.swift -o vision && ./vision *.png`.
