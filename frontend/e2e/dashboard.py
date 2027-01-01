"""Exercise the packaged Pages app. Browser requests never reach a real service."""
import datetime
from pathlib import Path
import shutil
import unittest
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2] / 'docs'
SITE = 'https://spa.test'


class Dashboard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.runtime = sync_playwright().start()
        cls.browser = cls.runtime.chromium.launch(executable_path=None if Path(cls.runtime.chromium.executable_path).exists() else shutil.which('chromium'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.runtime.stop()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 390, 'height': 844},
                                          timezone_id='America/Los_Angeles', service_workers='block')
        self.page.set_default_timeout(4500)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.route('**/*', self.route)
        self.writes = []
        self.allowed = True
        self.verified = True
        self.status = dict(connected=True, spaMode=True, spaTemp=52, spaSetPoint=101,
                           spaHeater=False, jetPump=True, filterPump=True,
                           session=dict(active=True, timeRemainingMs=175*60000))
        self.pending = [dict(address='192.0.2.7', time=1700000000000)]

    def tearDown(self):
        self.page.close()
        self.assertFalse(self.errors)

    def route(self, route):
        request = route.request
        if not request.url.startswith(SITE + '/'):
            return route.abort()
        path = request.url[len(SITE):].split('?')[0]
        if not path.startswith('/api/'):
            return route.fulfill(path=str(ROOT / (path.lstrip('/') + ('index.html' if path.endswith('/') else ''))))
        if request.method != 'GET':
            self.writes.append(path)
        if path == '/api/verification':
            return route.fulfill(json=dict(verified=self.verified))
        if not self.verified:
            return route.fulfill(status=403, json=dict(error='verification_required'))
        key = request.headers.get('x-access-key')
        if key not in ['owner', 'guest']:
            return route.fulfill(status=401, json={})
        if key == 'guest' and not self.allowed:
            if path == '/api/networks/request':
                return route.fulfill(json=dict(requested=True))
            return route.fulfill(status=403, json=dict(error='wifi_required'))
        if path == '/api/sessions/status':
            return route.fulfill(json=dict(active=False))
        if path == '/api/status':
            return route.fulfill(json=self.status)
        if path.startswith('/api/toggle/'):
            # Simulate lagging telemetry: heater and jet states remain unchanged.
            if path.endswith('spa-mode'):
                self.status['spaMode'] = not self.status['spaMode']
            return route.fulfill(json=dict(status=self.status))
        if key == 'owner':
            if path == '/api/keys':
                return route.fulfill(json=dict(guestStatus=dict(active=False),
                                                night=dict(history=[], channels=['Email'])))
            if path == '/api/keys/sessions':
                return route.fulfill(json=[])
            if path == '/api/keys/test-email':
                return route.fulfill(json={})
            if path == '/api/networks':
                if request.method == 'POST' and request.post_data_json.get('action') == 'approve':
                    self.pending = []
                return route.fulfill(json=dict(current='192.0.2.1', saved={}, matched=True,
                                                pending=self.pending, enabled=True))
        return route.fulfill(status=403, json={})

    def login(self, key='guest', night=False):
        self.page.clock.install(time=datetime.datetime(2026,12,30,7 if night else 18,34,
                                                       tzinfo=datetime.timezone.utc))
        self.page.goto(SITE + ('/admin/' if key=='owner' else '/'))
        self.page.locator('input').fill(key)
        self.page.get_by_text('Unlock',exact=True).click()

    def dashboard(self):
        expect(self.page.get_by_text('Spa & Jets',exact=True)).to_be_visible()
        expect(self.page.get_by_text('Turn On Spa',exact=True)).to_have_count(0)

    def test_forecast_and_timer_without_heater_signal(self):
        self.login()
        self.dashboard()
        card = self.page.locator('.heat-forecast')
        for item in ['98 min','12:12 PM','52°F','101°F']:
            expect(card).to_contain_text(item)
        expect(self.page.locator('body')).to_contain_text('175m until auto-off')
        self.assertFalse(self.writes)

    def test_temperature_feedback_without_heater_signal(self):
        self.status['session']['endTime'] = '2026-12-30T21:29:00Z'
        self.login()
        self.dashboard()
        label = self.page.locator('.reading [role=status]')
        expect(label).to_have_text('Spa mode on')
        self.page.clock.fast_forward(65000)
        expect(label).to_have_text('Steady for 1 min')
        self.status['spaTemp'] = 53
        self.page.clock.fast_forward(65000)
        expect(label).to_have_text('Up 1°F in 2 min')
        self.status['spaTemp'] = 56
        self.page.clock.fast_forward(300000)
        expect(label).to_have_text('Up 4°F in 7 min')
        expect(self.page.locator('.heat-forecast')).to_contain_text('56°F')
        expect(self.page.locator('body')).to_contain_text('175m until auto-off')
        self.assertFalse([path for path in self.writes if '/toggle/' in path])

    def test_heating_progress(self):
        self.login()
        self.dashboard()
        body = self.page.locator('body')
        expect(body).to_contain_text('Spa mode on')
        self.status['spaHeater'] = True
        self.page.clock.fast_forward(6000)
        expect(body).to_contain_text('🔥 Heating')
        expect(self.page.locator('.heat-forecast')).to_be_visible()
        self.status['spaTemp'] = 101
        self.page.clock.fast_forward(6000)
        expect(body).to_contain_text('✅ Ready')
        expect(body).to_contain_text('175m until auto-off')
        self.assertFalse(self.writes)

    def test_network_approval_without_session(self):
        self.allowed = False
        self.status.update(spaMode=False,session=None)
        self.login()
        self.page.get_by_text('Request access',exact=True).click()
        expect(self.page.get_by_text('Request sent',exact=True)).to_be_visible()
        self.allowed = True
        self.page.clock.fast_forward(11000)
        self.dashboard()
        self.assertEqual(self.writes,['/api/networks/request'])

    def test_night_circulation(self):
        self.login(night=True)
        self.dashboard()
        expect(self.page.locator('.heat-forecast')).to_have_count(0)
        expect(self.page.get_by_text('Spa mode on', exact=True)).to_be_visible()
        for button in self.page.locator('.ctrl-btn').all():
            expect(button).to_be_disabled()
        self.assertFalse(self.writes)

    def test_wifi_revocation(self):
        self.login()
        self.dashboard()
        self.allowed = False
        self.page.clock.fast_forward(6000)
        expect(self.page.get_by_text('Request access', exact=True)).to_be_visible()
        expect(self.page.locator('.spa-btn')).to_have_count(0)
        self.assertFalse(self.writes)

    def test_expired_check_hides_controls(self):
        self.login()
        self.dashboard()
        self.verified = False
        self.page.clock.fast_forward(6000)
        expect(self.page.get_by_text('Check again',exact=True)).to_be_visible()
        expect(self.page.locator('.spa-btn')).to_have_count(0)

    def test_small_screen_layout(self):
        self.page.set_viewport_size(dict(width=320, height=670))
        self.login()
        self.dashboard()
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        for button in self.page.locator('.ctrl-btn').all():
            self.assertGreaterEqual(button.bounding_box()['height'], 44)
            expect(button).to_have_attribute('aria-pressed', 'true')
        self.assertFalse(self.writes)

    def test_admin_approval_and_email(self):
        self.login('owner')
        logout = self.page.get_by_role('button', name='Logout').bounding_box()
        title = self.page.locator('header .eyebrow').bounding_box()
        self.assertLessEqual(title['x'] + title['width'], logout['x'])
        self.assertLessEqual(logout['x'] + logout['width'], self.page.viewport_size['width'])
        self.page.on('dialog',lambda dialog: dialog.accept())
        self.page.get_by_text('Approve for Redding').click()
        expect(self.page.get_by_text('Approve for Redding')).to_have_count(0)
        self.page.get_by_text('Send test email').click()
        expect(self.page.locator('body')).to_contain_text('Accepted by the email provider')
        self.assertEqual(self.writes,['/api/networks','/api/keys/test-email'])

    def test_one_spa_press_during_delayed_heater_feedback(self):
        self.status.update(spaMode=False, session=None)
        self.login()
        self.page.locator('.spa-btn').click()
        expect(self.page.locator('.spa-btn')).to_be_enabled(timeout=11000)
        expect(self.page.locator('body')).to_contain_text('Starting heater…')
        expect(self.page.locator('body')).not_to_contain_text('Change unconfirmed')
        self.assertEqual(self.writes,['/api/toggle/spa-mode','/api/toggle/spa-heater'])

    def test_one_jet_press_during_delayed_feedback(self):
        self.login()
        button=self.page.locator('.ctrl-btn').nth(1)
        button.click()
        expect(button).to_be_enabled(timeout=11000)
        self.assertEqual(self.writes,['/api/toggle/jet-pump'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
