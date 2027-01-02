import {expect,it} from "vitest";
import {nycsPublicMenu} from "@/lib/catering-preview";
import {renderToStaticMarkup} from "react-dom/server";
import {CateringEntryCard,CateringMenuPreview} from "@/components/catering-preview";
import {vi} from "vitest";
import CateringPage from "@/app/[locale]/haendler/catering/page";
const mock=vi.hoisted(()=>({profile:vi.fn(),event:vi.fn()}));
vi.mock("next-intl/server",()=>({setRequestLocale:vi.fn()}));
vi.mock("@/lib/auth",()=>({getMyProfile:mock.profile}));
vi.mock("@/lib/events",()=>({getEvent:mock.event}));
vi.mock("@/components/catering",()=>({Catering:({preview}:{preview:{items:string[]}[]})=><div data-testid="dealer-order-ui">{preview.reduce((n,g)=>n+g.items.length,0)}</div>}));
vi.mock("@/i18n/navigation",()=>({Link:"a"}));
const source=[
  {
    "type": "h",
    "parts": [
      {
        "text": "Speisen & Getränke"
      }
    ]
  },
  {
    "type": "p",
    "parts": [
      {
        "text": "Für euer leibliches Wohl sorgt Pippis Partyservice. Hier findet ihr die Speise- und Getränkekarte für den 03.01.2027."
      }
    ]
  },
  {
    "type": "p",
    "parts": [
      {
        "bold": true,
        "text": "Speisen & Süßes"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Schweineschnitzel im Brötchen – 6,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Putenschnitzel im Brötchen – 6,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Gemüseschnitzel im Brötchen – 6,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Leberkäse im Brötchen – 4,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Saitenwürstchen mit Brötchen – 4,00 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "½ belegtes Brötchen – 2,00 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "1 Stück Kuchen – 2,50 €"
      }
    ]
  },
  {
    "type": "p",
    "parts": [
      {
        "bold": true,
        "text": "Alkoholfreie Getränke & Heißgetränke"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Bier alkoholfrei (0,33 l Flasche) – 2,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Cola (0,33 l) – 2,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Fanta (0,33 l) – 2,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Sprudel sauer (0,5 l) – 2,00 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Apfelsaftschorle (0,5 l) – 2,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Tasse Kaffee – 1,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Tasse Tee – 1,50 €"
      }
    ]
  },
  {
    "type": "p",
    "parts": [
      {
        "bold": true,
        "text": "Weitere Getränke"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "Bier/Pils (0,33 l Flasche) – 2,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "¼ Württemberger Rotwein – 4,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "¼ Württemberger Weißwein – 4,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "¼ Württemberger Weißherbst – 4,50 €"
      }
    ]
  },
  {
    "type": "li",
    "parts": [
      {
        "text": "¼ Schorle vom Württemberger – 3,50 €"
      }
    ]
  },
  {
    "type": "p",
    "parts": [
      {
        "bold": true,
        "text": "Unser Konzept für 2027:"
      },
      {
        "text": " mehr Platz und angenehmere Laufwege statt maximaler Tischdichte."
      }
    ]
  },
  {
    "type": "h",
    "parts": [
      {
        "text": "Einlasszeiten"
      }
    ]
  }
] as const;
it("extracts only the 19 public list items and keeps exact names/prices",()=>{
 const groups=nycsPublicMenu(source as unknown as Parameters<typeof nycsPublicMenu>[0]);
 expect(groups.map(g=>g.items.length)).toEqual([7,7,5]);
 expect(groups[0].items).toContain("Schweineschnitzel im Brötchen – 6,50 €");
 expect(groups[1].items).toContain("Tasse Kaffee – 1,50 €");
 expect(groups[2].items).toContain("¼ Württemberger Rotwein – 4,50 €");
 expect(groups.flatMap(g=>g.items).join(" ")).not.toContain("Unser Konzept");
 const html=renderToStaticMarkup(<CateringMenuPreview locale="de" groups={groups}/>);
 expect(html).toContain("Speisekarte");expect(html).toContain("6,50 €");
 expect(html).not.toContain("Bestellung anfragen");expect(html).toContain("03.01. ab 10 Uhr");
});
it("links clearly to public catering with prior registration and no ordering promise",()=>{
 const tile=renderToStaticMarkup(<CateringEntryCard locale="de" nycs/>);
 expect(tile).toContain('href="/haendler/catering"');expect(tile).toContain("Speisekarte");expect(tile).toContain("frühestens ab 10 Uhr");expect(tile).toContain("New Year Cardshow · 03.01.");
 const generic=renderToStaticMarkup(<CateringEntryCard locale="de"/>);expect(generic).not.toContain("ab 10 Uhr");
 const empty=renderToStaticMarkup(<CateringMenuPreview locale="de" groups={[]}/>);
 expect(empty).toContain("#speisekarte");expect(empty).toContain("Als Händler anmelden oder registrieren");
});

it("the direct catering entry renders the public menu without a login and preserves gated dealer UI",async()=>{
 const route={params:Promise.resolve({locale:"de"}),searchParams:Promise.resolve({})};
 mock.event.mockResolvedValue({published:true,details:{description:source}});
 mock.profile.mockResolvedValueOnce(null);
 const guest=renderToStaticMarkup(await CateringPage(route));
 expect(guest).toContain('data-testid="public-catering-menu"');
 expect(guest).toContain("Gemüseschnitzel");
 expect(guest).not.toContain('data-testid="dealer-order-ui"');
 mock.profile.mockResolvedValueOnce({nickname:"Dealer"});
 const signed=renderToStaticMarkup(await CateringPage(route));
 expect(signed).toContain('data-testid="dealer-order-ui">19');
});
