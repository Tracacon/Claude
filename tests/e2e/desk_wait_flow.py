"""Browser wiring: two guest devices, monitor QR, private group code, cancellation. SQL tests cover real roles/concurrency semantics."""
import os,re,sys
from playwright.sync_api import expect,sync_playwright
base=sys.argv[1]
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),args=['--no-sandbox']) as browser:
        team=browser.new_page(viewport={'width':390,'height':844});team.set_default_timeout(12000)
        team.goto(base+'/de/registrieren');team.get_by_label('E-Mail-Adresse').fill('desk-wait@example.com');team.get_by_label('Nickname').fill('DeskWaitTeam');team.get_by_label('Passwort',exact=True).fill('TestDesk2027!');team.get_by_label('Ich bin mindestens 16 Jahre alt.').check();team.get_by_role('checkbox',name=re.compile('Community-Regeln')).check();team.get_by_role('button',name='Konto erstellen').click();team.get_by_label('Bestätigungscode').fill('123456');team.get_by_role('button',name='Konto aktivieren').click();expect(team).to_have_url(re.compile('/de/profil$'))
        team.goto(base+'/de/team/einlass');event=team.get_by_role('heading',name='Messe Kornwestheim').locator('..');event.get_by_role('link',name='Probe starten').click();team.get_by_role('link',name='Tageskassen-Steuerung',exact=True).click()
        control=team.get_by_test_id('desk-wait-control');expect(control).to_be_visible();expect(team.get_by_role('button',name='Wartenummer ausgeben',exact=True)).to_have_count(0)
        event_id=re.search(r'/einlass/([a-f0-9-]+)',team.url).group(1)
        monitor=team.context.new_page();monitor.goto(base+f'/de/einlass/{event_id}?probe=1&tageskasse=1&bildschirm=1');expect(monitor.get_by_test_id('desk-handoff-monitor')).to_have_count(0)
        control.get_by_role('button',name='Wartelistennummer erstellen').click();private=team.get_by_test_id('private-desk-qr');expect(private).to_contain_text('K 1');expect(monitor.get_by_test_id('desk-handoff-monitor')).to_be_visible();code1=private.locator('code').inner_text().replace(' ','');image1=monitor.get_by_test_id('desk-handoff-monitor').locator('img').get_attribute('src')
        one_context=browser.new_context();one_context.add_cookies(team.context.cookies());one=one_context.new_page();one.goto(base+f'/de/einlass/{event_id}?probe=1&tageskasse=1#uebergabe={code1}');panel=one.get_by_test_id('desk-wait-guest');expect(panel).to_contain_text('K 1');assert code1 not in one.url
        control.get_by_role('button',name='Wartelistennummer erstellen').click();expect(private).to_contain_text('K 2');code2=private.locator('code').inner_text().replace(' ','');assert code1!=code2;expect(monitor.get_by_test_id('desk-handoff-monitor').locator('img')).not_to_have_attribute('src',image1)
        two_context=browser.new_context();two_context.add_cookies(team.context.cookies());two=two_context.new_page();two.goto(base+f'/de/einlass/{event_id}?probe=1&tageskasse=1#uebergabe={code2}');expect(two.get_by_test_id('desk-wait-guest')).to_contain_text('K 2')
        control.get_by_label('Geschätzte Wartezeit (Minuten)').fill('30');control.get_by_role('button',name='Wartezeit anzeigen').click();expect(two.get_by_text(re.compile('Geschätzte Wartezeit: ca. 30'))).to_be_visible(timeout=20000)
        panel.get_by_role('button',name='Warteplatz freigeben').click();panel.get_by_role('button',name='Ja, freigeben').click();expect(panel).to_contain_text('Warteplatz freigegeben')
        team.get_by_role('button',name='Tageskasse öffnen').click();expect(monitor.get_by_test_id('desk-handoff-monitor')).to_have_count(0);team.get_by_role('button',name='Nächste Nummer rufen').click();expect(team.get_by_test_id('kasse-called')).to_contain_text('Kunde K 2');expect(two.get_by_test_id('desk-wait-guest')).to_contain_text('Du bist dran',timeout=20000)
