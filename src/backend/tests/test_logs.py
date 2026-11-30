"""Журнал: доступ, наживо, завантаження."""


def test_user_forbidden(client, users):
    assert client.get("/api/logs/vanilla", headers=users["user"]).status_code == 403


def test_list_files(client, users):
    r = client.get("/api/logs/vanilla", headers=users["moderator"])
    assert r.status_code == 200
    assert "latest.log" in [f["name"] for f in r.json()]


def test_live_returns_only_new_lines(client, users, logs_dir):
    headers = users["moderator"]

    # 1. Перше підключення — весь файл
    first = client.get("/api/logs/vanilla/live", headers=headers).json()
    assert first["reset"] is True
    assert first["lines"][-1].endswith("Done!")

    # 2. Нічого нового
    second = client.get("/api/logs/vanilla/live", params={"offset": first["offset"]}, headers=headers).json()
    assert second["lines"] == []

    # 3. Дописали рядок — приходить лише він
    with open(logs_dir / "latest.log", "a", encoding="utf-8") as f:
        f.write("[12:00:09] [Server thread/INFO]: New line\n")

    third = client.get("/api/logs/vanilla/live", params={"offset": second["offset"]}, headers=headers).json()
    assert third["lines"] == ["[12:00:09] [Server thread/INFO]: New line"]


def test_download(client, users):
    r = client.get("/api/logs/vanilla/latest.log/download", headers=users["moderator"])
    assert r.status_code == 200
    assert "Done!" in r.text


def test_bad_filenames(client, users):
    for name in ["secret.txt", "latest"]:
        r = client.get(f"/api/logs/vanilla/{name}/download", headers=users["moderator"])
        assert r.status_code == 400, name


def test_unknown_server(client, users):
    assert client.get("/api/logs/abc", headers=users["moderator"]).status_code == 404

def test_live_accepts_offset_zero(client, users):
    # Порожній latest.log після перезапуску сервера дає offset = 0
    r = client.get("/api/logs/vanilla/live", params={"offset": 0}, headers=users["moderator"])
    assert r.status_code == 200


def test_live_big_file_without_newline(client, users, logs_dir):
    # Файл більший за 32 КБ і без переносу рядка — перевіряє гілку з len(chunk)
    log_file = logs_dir / "latest.log"
    original = log_file.read_text(encoding="utf-8")
    try:
        log_file.write_text("x" * 40_000, encoding="utf-8")
        r = client.get("/api/logs/vanilla/live", headers=users["moderator"])
        assert r.status_code == 200
        assert r.json()["lines"] == []
    finally:
        # Повертаємо файл, щоб не зламати інші тести
        log_file.write_text(original, encoding="utf-8")