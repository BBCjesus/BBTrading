"""Synthetic local publication boundaries; no real instance or network access."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('bbtrading_release',Path(__file__).resolve().parents[1]/'release.py')
release=importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='bbtrading-release-')
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.source=self.root/'repository'; self.source.mkdir()
        self.instance=self.root/'production'; (self.instance/'config').mkdir(parents=True)
        (self.instance/'config/instance.json').write_text(json.dumps({'mode':'production','uiPort':15931,'apiPort':18766}))
        for folder in ['frontend','backend']:
            (self.source/folder).mkdir()
            (self.source/folder/'package-lock.json').write_text(json.dumps({'packages':{'':{},'node_modules/example':{'version':'1.0.0'}}}))
        (self.source/'frontend/dist').mkdir(); (self.source/'frontend/dist/index.html').write_text('synthetic')
        (self.source/'backend/package.json').write_text('{"version":"1.0.0"}')
        self.patcher=patch.object(release,'SOURCE',self.source); self.patcher.start(); self.addCleanup(self.patcher.stop)

    def test_payload_excludes_private_files_dependencies_and_tests(self):
        (self.source/'LICENSE-BBLIFE.txt').write_text('synthetic license notice')
        for name in ['.env','.env.local','auth.json','credentials.json','api.token','private.key','test_example.py']:
            (self.source/'backend'/name).write_text('synthetic private placeholder')
        (self.source/'backend/.env.example').write_text('EXAMPLE=')
        names={rel.as_posix() for _,rel in release.payload()}
        self.assertIn('backend/.env.example',names)
        self.assertIn('LICENSE-BBLIFE.txt',names)
        self.assertTrue(all('placeholder' not in path for path in names))
        for name in ['.env','.env.local','auth.json','credentials.json','api.token','private.key','test_example.py']:
            self.assertNotIn('backend/'+name,names)

    def test_changed_dependency_lock_is_rejected_before_copying_app(self):
        target=self.instance/'app/frontend'; target.mkdir(parents=True)
        (target/'package-lock.json').write_text(json.dumps({'packages':{'':{},'node_modules/example':{'version':'0.9.0'}}}))
        with patch.object(release.socket.socket,'connect_ex',return_value=1):
            with self.assertRaisesRegex(RuntimeError,'Dependency lock changed'):
                release.publish(self.instance,'synthetic')
        self.assertFalse((self.instance/'app/frontend/dist/index.html').exists())

    def test_live_payload_drift_is_rejected_and_existing_file_is_preserved(self):
        with patch.object(release.socket.socket,'connect_ex',return_value=1):
            release.publish(self.instance,'first')
            target=self.instance/'app/frontend/dist/index.html'; target.write_text('user modification')
            with self.assertRaisesRegex(RuntimeError,'Live payload differs'):
                release.publish(self.instance,'second')
        self.assertEqual(target.read_text(),'user modification')


    def test_release_label_cannot_escape_the_release_directory(self):
        for label in ['../outside', 'nested/label', '']:
            with self.subTest(label=label), patch.object(release.socket.socket,'connect_ex',return_value=1):
                with self.assertRaisesRegex(RuntimeError,'release label'):
                    release.publish(self.instance,label)
        self.assertFalse((self.instance/'outside').exists())
        self.assertFalse((self.instance/'app/frontend/dist/index.html').exists())

    def test_active_manifest_cannot_move_instance_data_out_of_app(self):
        with patch.object(release.socket.socket,'connect_ex',return_value=1):
            release.publish(self.instance,'first')
            data=self.instance/'data/business.json'; data.parent.mkdir(exist_ok=True)
            data.write_text('synthetic business record')
            manifest=self.instance/'releases/active.json'
            state=json.loads(manifest.read_text())
            state['files']['../data/business.json']=release.sha(data)
            manifest.write_text(json.dumps(state))
            with self.assertRaisesRegex(RuntimeError,'manifest path'):
                release.publish(self.instance,'second')
        self.assertEqual(data.read_text(),'synthetic business record')
        self.assertFalse((self.instance/'releases/second').exists())

if __name__=='__main__': unittest.main()
