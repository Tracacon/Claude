"""Browser-Test mit dem lokalen Supabase-Testserver: Admin-Zugang und Team-Grenze."""
import os
import secrets
import re
import sys
from playwright.sync_api import expect, sync_playwright

FIXTURE_PASSWORD = secrets.token_urlsafe(24)

base = sys.argv[1]
admin_button = "Admin-Bereich öffnen"

def register(page, email, nickname):
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(FIXTURE_PASSWORD)
    page.get_by_label("Passwort wiederholen").fill(FIXTURE_PASSWORD)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))

def menu(page):
    page.get_by_role("button", name="Profilmenü").click()
    return page.get_by_role("region", name="Profilmenü")

def admin_page(page):
    expect(page).to_have_url(re.compile(r"/de/admin$"))
    expect(page.get_by_role("heading", name="Verwaltung: Nutzer und Rollen")).to_be_visible()

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        phone = dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        a = browser.new_page(**phone)
        member = browser.new_page(**phone)
        register(a, "admin@example.invalid", "AdminProbe")
        register(member, "team@example.invalid", "TeamProbe")

        expect(menu(member).get_by_role("button", name=admin_button)).to_have_count(0)
        member.goto(base + "/de/admin")
        expect(member).to_have_url(re.compile(r"/de$"))

        menu(a).get_by_role("button", name=admin_button).click()
        admin_page(a)
        row = a.locator("li", has_text="team@example.invalid")
        row.get_by_label("Rolle").select_option("team")
        row.get_by_role("button", name="Ändern").click()
        expect(row.get_by_text("Rolle geändert.")).to_be_visible()

        member.goto(base + "/de/profil")
        panel = menu(member)
        expect(panel.get_by_role("link", name="Team", exact=True)).to_be_visible()
        expect(panel.get_by_role("button", name=admin_button)).to_have_count(0)
        member.goto(base + "/de/admin")
        expect(member).to_have_url(re.compile(r"/de$"))

        for preview in ("Händler", "Besucher"):
            a.goto(base + "/de/profil")
            menu(a).get_by_role("button", name=preview, exact=True).click()
            banner = a.get_by_role("status").filter(has_text="Du siehst die App gerade")
            expect(banner).to_be_visible()
            if preview == "Händler":
                menu(a).get_by_role("button", name=admin_button).click()
            else:
                banner.get_by_role("button", name=admin_button).click()
            admin_page(a)
            expect(banner).to_have_count(0)

print("Admin aus Profil und beiden Vorschauen erreichbar. Team und Besucher bleiben gesperrt.")
