"""Isolated Bash wizard tests. Docker and host network commands are synthetic."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
BASH = os.environ.get("BBTRADING_TEST_BASH") or shutil.which("bash")
IMAGE = re.search(r"^    image: (.+)$", (ROOT / "docker/compose.release.yaml").read_text(), re.M)[1]

DOCKER = r'''#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$MOCK_LOG"
case "$1" in
  context) printf '%s\n' "${MOCK_ENDPOINT:-unix:///var/run/docker.sock}" ;;
  info) if [[ $* == *--format* ]]; then printf '%s\n' "${MOCK_PLATFORM:-linux/x86_64}"; fi ;;
  ps|volume) [[ ${MOCK_COLLISION:-0} != 1 ]] || printf 'existing-project\n' ;;
  pull) [[ ${MOCK_PULL_FAIL:-0} != 1 ]] || exit 11 ;;
  image) printf 'linux/amd64\n' ;;
  inspect) printf '%s\n' "${MOCK_HEALTH:-running healthy}" ;;
  compose)
    shift
    while [[ $# -gt 0 ]]; do
      case "$1" in
        --project-directory|--env-file|-f|-p) shift 2 ;;
        *) break ;;
      esac
    done
    # The installer's saved access configuration wins over ambient shell variables.
    if [[ $1 != version ]]; then
      [[ -z ${BBTRADING_BIND_ADDRESS:-}${BBTRADING_PORT:-}${BBTRADING_PUBLIC_URL:-}${BBTRADING_TRUSTED_PROXIES:-} ]] || exit 19
    fi
    case "$1" in
      version) printf 'v2.30.0\n' ;;
      config) if [[ $* == *--images* ]]; then printf '%s\n' "$MOCK_IMAGE"; fi ;;
      up) [[ ${MOCK_UP_FAIL:-0} != 1 ]] || exit 12 ;;
      ps) if [[ $* == *'-q app'* ]]; then printf 'synthetic-container\n'; fi ;;
      exec) printf 'http://127.0.0.1:35931/?access=synthetic-only\n' ;;
      stop|start|logs) ;;
      *) exit 97 ;;
    esac ;;
  *) exit 98 ;;
esac
'''


@unittest.skipUnless(BASH, "Bash is required (set BBTRADING_TEST_BASH on Windows)")
class DockerInstallTests(unittest.TestCase):
    def posix(self, value):
        if os.name != "nt":
            return str(value)
        return subprocess.check_output(
            [BASH, "--noprofile", "--norc", "-c", 'cygpath -u "$1"', "test", str(value)],
            text=True,
        ).strip()

    def setUp(self):
        scratch = ROOT / ".local/docker-installer-tests"
        scratch.mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.source = self.base / "source"
        (self.source / "docker").mkdir(parents=True)
        for name in ("install.sh", "docker/manage.sh", "docker/compose.release.yaml"):
            shutil.copyfile(ROOT / name, self.source / name)
        self.bin = self.base / "bin"
        self.bin.mkdir()
        tools = {
            "docker": DOCKER,
            "ss": '#!/usr/bin/env bash\n[[ ${MOCK_BUSY:-0} != 1 ]] || printf "LISTEN 0 10 0.0.0.0:35931 *:*\\n"\n',
            "ip": '#!/usr/bin/env bash\nprintf "2: eth0 inet 192.168.50.20/24 scope global eth0\\n"\n',
        }
        for name, content in tools.items():
            tool = self.bin / name
            tool.write_text(content, encoding="utf-8", newline="\n")
            tool.chmod(0o755)
        self.install = self.base / "installed app"
        self.install_posix = self.posix(self.install)
        self.log = self.base / "docker.log"
        self.env = os.environ.copy()
        for key in ("DOCKER_HOST", "DOCKER_CONTEXT"):
            self.env.pop(key, None)
        self.env.update({"MOCK_LOG": self.posix(self.log), "MOCK_IMAGE": IMAGE})

    def run_bash(self, script, answers="", **overrides):
        env = self.env | overrides
        result = subprocess.run(
            [BASH, "--noprofile", "--norc", "-c",
             'export PATH="$1:$PATH"; bash "$2"', "test", self.posix(self.bin), self.posix(script)],
            input=answers.encode("utf-8"), capture_output=True, env=env, timeout=30,
        )
        result.stdout = result.stdout.decode("utf-8")
        result.stderr = result.stderr.decode("utf-8")
        return result

    def wizard(self, fields=None, **overrides):
        fields = fields if fields is not None else [self.install_posix, "", "", "yes"]
        return self.run_bash(self.source / "install.sh", "\n".join(fields) + "\n", **overrides)

    def calls(self):
        return self.log.read_text(encoding="utf-8") if self.log.exists() else ""

    def assert_not_started(self):
        self.assertFalse(self.install.exists())
        self.assertNotIn("pull --platform", self.calls())
        self.assertNotIn("up -d", self.calls())

    def test_invalid_inputs_are_rejected_before_mutation(self):
        cases = [
            [self.install_posix, "9"],
            [self.install_posix, "1", "0"],
            [self.install_posix, "1", "80"],
            [self.install_posix, "1", "035931"],
            [self.install_posix, "1", "65536"],
            [self.install_posix, "2", "8.8.8.8"],
            [self.install_posix, "2", "192.168.50.999"],
            [self.install_posix, "2", "192.168.50.21"],
            [self.install_posix, "3", "https://trading.example.com/path"],
            [self.install_posix, "3", "trading.example.com", "172.17.0.0/16"],
            [self.install_posix, "3", "trading.example.com", "172.17.0.1,"],
            [self.install_posix, "1", "35931", "no"],
        ]
        for fields in cases:
            with self.subTest(fields=fields[1:]):
                result = self.wizard(fields)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assert_not_started()

    def test_existing_directory_and_source_paths_are_preserved(self):
        existing = self.base / "existing"
        existing.mkdir()
        marker = existing / "keep.txt"
        marker.write_text("synthetic-existing-state")
        for target in (self.posix(existing), self.posix(self.source / "inside"), self.posix(self.base) + "/../bad"):
            result = self.wizard([target, "1", "35931", "yes"])
            self.assertNotEqual(result.returncode, 0)
            self.assert_not_started()
        self.assertEqual(marker.read_text(), "synthetic-existing-state")

    def test_preflight_failures_do_not_pull_or_create_directory(self):
        for overrides in (
            {"MOCK_ENDPOINT": "tcp://remote.example:2376"},
            {"MOCK_PLATFORM": "linux/aarch64"},
            {"MOCK_BUSY": "1"},
            {"MOCK_COLLISION": "1"},
            {"MOCK_IMAGE": "ghcr.io/bbcjesus/bbtrading:latest"},
        ):
            with self.subTest(overrides=overrides):
                result = self.wizard(**overrides)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assert_not_started()

    def test_pull_failure_keeps_target_absent(self):
        result = self.wizard(MOCK_PULL_FAIL="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.install.exists())
        self.assertIn("pull --platform linux/amd64 " + IMAGE, self.calls())
        self.assertNotIn("up -d", self.calls())

    def test_local_success_uses_saved_configuration_and_fixed_image(self):
        (self.source / ".env").write_text("BBTRADING_PORT=40000\n")
        result = self.wizard(
            [self.install_posix, "", "45933", "yes"],
            BBTRADING_BIND_ADDRESS="0.0.0.0", BBTRADING_PORT="40001",
            BBTRADING_PUBLIC_URL="https://wrong.example", BBTRADING_TRUSTED_PROXIES="*",
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        settings = (self.install / ".env").read_text()
        self.assertIn("BBTRADING_BIND_ADDRESS=127.0.0.1\n", settings)
        self.assertIn("BBTRADING_PORT=45933\n", settings)
        self.assertIn("BBTRADING_PUBLIC_URL=http://127.0.0.1:45933\n", settings)
        self.assertTrue((self.install / ".installed").is_file())
        self.assertEqual((self.install / "compose.yaml").read_bytes(), (self.source / "docker/compose.release.yaml").read_bytes())
        self.assertIn("--env-file /dev/null", self.calls())
        self.assertIn("up -d --no-build --pull never app", self.calls())
        self.assertNotIn("down", self.calls())

    def test_lan_and_proxy_configuration(self):
        for mode, fields, expected in (
            ("lan", ["2", "192.168.50.20", "45931"], "http://192.168.50.20:45931"),
            ("proxy", ["3", "trading.example.com", "172.17.0.1,127.0.0.1", "45932"], "https://trading.example.com"),
        ):
            with self.subTest(mode=mode):
                target = self.base / mode
                result = self.wizard([self.posix(target), *fields, "yes"])
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                settings = (target / ".env").read_text()
                self.assertIn("BBTRADING_PUBLIC_URL=" + expected + "\n", settings)
                if mode == "proxy":
                    self.assertIn("BBTRADING_BIND_ADDRESS=127.0.0.1", settings)
                    self.assertIn("BBTRADING_TRUSTED_PROXIES=172.17.0.1,127.0.0.1", settings)

    def test_startup_failure_preserves_files_and_stops_only_new_project(self):
        for mode, overrides in (("up-failure", {"MOCK_UP_FAIL": "1"}), ("unhealthy", {"MOCK_HEALTH": "running unhealthy"})):
            with self.subTest(mode=mode):
                target = self.base / mode
                result = self.wizard([self.posix(target), "1", "35931", "yes"], **overrides)
                self.assertNotEqual(result.returncode, 0)
                self.assertTrue((target / ".env").is_file())
                self.assertFalse((target / ".installed").exists())
                project = (target / ".bbtrading-project").read_text().strip()
                self.assertIn(f"-p {project} stop app", self.calls())
                self.assertNotIn("down", self.calls())

    def test_manage_uses_recorded_project_and_does_not_accept_destructive_commands(self):
        result = self.wizard()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        project = (self.install / ".bbtrading-project").read_text().strip()
        script = self.install / "manage.sh"
        for action in ("status", "start", "stop", "logs", "access"):
            result = subprocess.run(
                [BASH, "--noprofile", "--norc", "-c", 'export PATH="$1:$PATH"; bash "$2" "$3"',
                 "test", self.posix(self.bin), self.posix(script), action],
                capture_output=True, text=True, encoding="utf-8", env=self.env, timeout=30,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(f"-p {project} start app", self.calls())
        result = subprocess.run(
            [BASH, "--noprofile", "--norc", self.posix(script), "down"],
            capture_output=True, text=True, encoding="utf-8", env=self.env, timeout=30,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("down", self.calls())
        (self.install / ".installed").unlink()
        result = subprocess.run(
            [BASH, "--noprofile", "--norc", "-c", 'export PATH="$1:$PATH"; bash "$2" start',
             "test", self.posix(self.bin), self.posix(script)],
            capture_output=True, text=True, encoding="utf-8", env=self.env, timeout=30,
        )
        self.assertNotEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
