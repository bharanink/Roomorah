import type { TranslationKey } from './en.js';

export const ta: Record<TranslationKey, string> = {
  // Brand & common
  'brand.name': 'Roomorah',
  'brand.tagline': 'ஸ்மார்ட் பிஜி மேலாண்மை. எளிமைப்படுத்தப்பட்டது.',
  'brand.subtitle':
    'அறைகள், குடியிருப்பாளர்கள், வாடகை, கட்டணங்கள் மற்றும் தினசரி பிஜி செயல்பாடுகளை ஒரே எளிய தளத்தில் நிர்வகிக்கவும்.',
  'common.getStarted': 'தொடங்கவும்',
  'common.exploreFeatures': 'அம்சங்களைப் பார்க்க',
  'common.learnMore': 'மேலும் அறிய',
  'common.contactSales': 'தொடர்பு கொள்ள',
  'common.backToHome': 'முகப்புக்குச் செல்ல',
  'common.loading': 'ஏற்றுகிறது...',
  'common.retry': 'மீண்டும் முயற்சிக்கவும்',
  'common.close': 'மூடு',
  'common.save': 'சேமி',
  'common.cancel': 'ரத்து செய்',
  'common.submit': 'சமர்ப்பி',
  'common.search': 'தேடு',
  'common.clear': 'அழி',
  'common.perMonth': 'மாதத்திற்கு',
  'common.comingSoon': 'கட்டம் 2 வெளியீடு',
  'common.lightMode': 'வெளிர் பயன்முறை',
  'common.darkMode': 'இருண்ட பயன்முறை',
  'common.toggleTheme': 'தோற்ற பயன்முறையை மாற்றவும்',
  'common.language': 'மொழி',
  'common.selectLanguage': 'மொழியைத் தேர்ந்தெடுக்கவும்',
  'common.menu': 'பட்டியல்',
  'common.openMenu': 'வழிசெலுத்தல் பட்டியலைத் திறக்கவும்',
  'common.closeMenu': 'வழிசெலுத்தல் பட்டியலை மூடவும்',
  'common.skipToContent': 'முதன்மை உள்ளடக்கத்திற்குச் செல்லவும்',
  'common.previous': 'முந்தைய',
  'common.next': 'அடுத்த',
  'common.pageOf': 'பக்கம் {{current}} / {{total}}',
  'common.offlineTitle': 'இணைய இணைப்பு இல்லை',
  'common.offlineDescription':
    'உங்கள் இணைய இணைப்பைச் சரிபார்க்கவும் அல்லது Roomorah API சேவையகம் இயங்குகிறதா எனப் பார்க்கவும்.',

  // Navigation
  'nav.home': 'முகப்பு',
  'nav.features': 'அம்சங்கள்',
  'nav.pgManagement': 'பிஜி மேலாண்மை',
  'nav.pricing': 'விலை',
  'nav.about': 'எங்களைப் பற்றி',
  'nav.contact': 'தொடர்பு',
  'nav.help': 'உதவி & கேள்விகள்',
  'nav.login': 'உள்நுழைக',
  'nav.register': 'கணக்கு உருவாக்க',
  'nav.privacy': 'தனியுரிமைக் கொள்கை',
  'nav.terms': 'விதிமுறைகள் & நிபந்தனைகள்',

  // Hero & Homepage
  'home.hero.badge': 'இந்திய பிஜி மற்றும் விடுதி உரிமையாளர்களுக்காக உருவாக்கப்பட்டது',
  'home.hero.title': 'ஸ்மார்ட் பிஜி மேலாண்மை. எளிமைப்படுத்தப்பட்டது.',
  'home.hero.description':
    'தெளிவு மற்றும் வேகத்திற்காக வடிவமைக்கப்பட்ட ஒரே எளிய தளத்தில் அறைகள், குடியிருப்பாளர்கள், வாடகை மற்றும் தினசரி பிஜி பணிகளை நிர்வகிக்கவும்.',
  'home.hero.primaryCta': 'தொடங்கவும்',
  'home.hero.secondaryCta': 'அம்சங்களைப் பார்க்க',
  'home.hero.note': 'இந்தியா முழுவதும் உள்ள ஒற்றை மற்றும் பல கட்டிட பிஜி உரிமையாளர்களுக்காக வடிவமைக்கப்பட்டது.',

  // Interactive Product Preview Mockup
  'preview.badge': 'செயல்பாட்டு முன்னோட்டம்',
  'preview.title': 'தினசரி பிஜி செயல்பாடுகளை Roomorah எவ்வாறு ஒழுங்குபடுத்துகிறது என்பதைப் பாருங்கள்',
  'preview.subtitle':
    'அறை இருப்பு, மாதாந்திர வாடகை கண்காணிப்பு மற்றும் குடியிருப்பாளர் நிலையை விளக்கும் மாதிரி முன்னோட்டம்.',
  'preview.tab.rooms': 'அறைகள் & படுக்கைகள்',
  'preview.tab.rent': 'வாடகை கணக்கு',
  'preview.tab.tenants': 'குடியிருப்பாளர்கள்',
  'preview.kpi.totalBeds': 'மொத்த படுக்கைகள்',
  'preview.kpi.occupied': 'நிரம்பிய படுக்கைகள்',
  'preview.kpi.pendingRent': 'நிலுவை வாடகை',
  'preview.kpi.openTickets': 'பராமரிப்பு கோரிக்கைகள்',
  'preview.filter.allFloors': 'அனைத்து தளங்களும்',
  'preview.filter.floor1': 'தளம் 1',
  'preview.filter.floor2': 'தளம் 2',
  'preview.status.occupied': 'நிரம்பியது',
  'preview.status.vacant': 'காலியாக உள்ளது',
  'preview.status.paid': 'செலுத்தப்பட்டது',
  'preview.status.due': 'நிலுவை',
  'preview.sampleDataNotice': 'கட்டம் 1 தயாரிப்பு முன்னோட்டத்திற்கான மாதிரி வடிவமைப்பு.',

  // Key Benefits
  'home.benefits.eyebrow': 'ஏன் Roomorah',
  'home.benefits.title': 'சிதறிய எக்செல் தாள்கள் மற்றும் காகித பதிவேடுகளுக்கு விடை கொடுங்கள்',
  'home.benefits.subtitle':
    'ஒவ்வொரு படுக்கை, வாடகை ரசீது மற்றும் குடியிருப்பாளர் பதிவும் ஒரே அமைதியான தளத்தில் ஒழுங்கமைக்கப்படுகிறது.',
  'home.benefits.item1.title': 'தெளிவான படுக்கை மற்றும் அறை நிலை',
  'home.benefits.item1.desc':
    'தளம் வாரியான படுக்கை இருப்பு, பகிர்வு வகைகள் மற்றும் காலி செய்யும் தேதிகளை ஒரே பார்வையில் காண்க.',
  'home.benefits.item2.title': 'ஒழுங்கான வாடகை & முன்பண கணக்கு',
  'home.benefits.item2.desc':
    'மாதாந்திர வாடகை சுழற்சிகள், பாதுகாப்பு வைப்பு மற்றும் கட்டண நிலைகளை இந்திய ரூபாயில் கண்காணிக்கவும்.',
  'home.benefits.item3.title': 'பல கட்டிடங்களுக்குத் தயாரான அமைப்பு',
  'home.benefits.item3.desc':
    'ஒரு பிஜி கட்டிடத்துடன் தொடங்கி, நிறுவன வாரியான பாதுகாப்புடன் பல கிளைகளுக்கு விரிவாக்குங்கள்.',
  'home.benefits.item4.title': 'எல்லோரும் எளிதில் பயன்படுத்தலாம்',
  'home.benefits.item4.desc':
    'தமிழ், ஆங்கிலம், இந்தி மொழி ஆதரவு மற்றும் வெளிர்/இருண்ட பயன்முறையுடன் எளிய பணிப்பாய்வு.',

  // Features Overview
  'home.features.eyebrow': 'முதன்மை திறன்கள்',
  'home.features.title': 'நவீன பிஜி நிர்வாகத்திற்குத் தேவையான அனைத்தும்',
  'home.features.f1.title': 'அறை & படுக்கை பட்டியல்',
  'home.features.f1.desc': 'தளங்கள், ஒற்றை/இரு/மூன்று பகிர்வு அறைகள் மற்றும் படுக்கை கட்டணங்களை அமைக்கவும்.',
  'home.features.f2.title': 'குடியிருப்பாளர் பதிவுகள்',
  'home.features.f2.desc': 'குடியிருப்பாளர் விவரங்கள், அவசர தொடர்புகள் மற்றும் சேர்க்கை வரலாற்றை நிர்வகிக்கவும்.',
  'home.features.f3.title': 'வாடகை & வைப்பு கணக்குகள்',
  'home.features.f3.desc': 'மாதாந்திர நிலுவைகள், பகுதி கட்டணங்கள் மற்றும் பாதுகாப்பு வைப்புகளை கண்காணிக்கவும்.',
  'home.features.f4.title': 'பங்கு அடிப்படையிலான அணுகல்',
  'home.features.f4.desc': 'உரிமையாளர்கள், மேலாளர்கள், வார்டன்கள் மற்றும் கணக்காளர்களுக்கான திட்டமிட்ட அனுமதிகள்.',
  'home.features.f5.title': 'பராமரிப்பு & புகார் கண்காணிப்பு',
  'home.features.f5.desc': 'அறை பழுதுபார்ப்பு மற்றும் வைஃபை கோரிக்கைகளை பதிவு செய்து நிலையை கண்காணிக்கவும்.',
  'home.features.f6.title': 'மொபைல் செயலி அடித்தளம்',
  'home.features.f6.desc': 'இணைய தளத்துடன் இணைந்த நேட்டிவ் React Native மொபைல் செயலி.',

  // How Roomorah Works
  'home.howItWorks.eyebrow': 'செயல்படும் விதம்',
  'home.howItWorks.title': 'உங்கள் பிஜியை ஒழுங்குபடுத்த மூன்று எளிய படிகள்',
  'home.howItWorks.step1.title': 'கட்டிடம் & படுக்கைகளை அமைக்கவும்',
  'home.howItWorks.step1.desc': 'தளங்கள், அறைகள், பகிர்வு எண்ணிக்கை மற்றும் மாதாந்திர வாடகையைச் சேர்க்கவும்.',
  'home.howItWorks.step2.title': 'குடியிருப்பாளர்களைச் சேர்க்கவும்',
  'home.howItWorks.step2.desc':
    'படுக்கைகளை ஒதுக்கி, முன்பணம் மற்றும் சேரும் தேதியை ஒரே இடத்தில் பதிவு செய்யவும்.',
  'home.howItWorks.step3.title': 'வாடகை & அன்றாட பணிகளைக் கண்காணிக்கவும்',
  'home.howItWorks.step3.desc':
    'இருப்பு நிலை, நிலுவை வாடகை மற்றும் பணியாளர் செயல்பாடுகளை எளிதில் பார்க்கவும்.',

  // Owner & Tenant sections
  'home.owners.eyebrow': 'பிஜி உரிமையாளர்கள் & மேலாளர்களுக்கு',
  'home.owners.title': 'முழுமையான செயல்பாட்டுத் தெளிவு',
  'home.owners.point1': 'அறையை வாக்களிக்கும் முன் ஒவ்வொரு தளத்திலும் சரியான படுக்கை இருப்பை அறியுங்கள்.',
  'home.owners.point2': 'மாதாந்திர வசூல் மற்றும் நிலுவை தொகையை ₹ மதிப்பில் தெளிவாகப் பாருங்கள்.',
  'home.owners.point3': 'தெளிவான குழு அனுமதிகளுடன் பல கிளை வளர்ச்சிக்குத் தயாராகுங்கள்.',
  'home.tenants.eyebrow': 'குடியிருப்பாளர் அனுபவம்',
  'home.tenants.title': 'ஒவ்வொரு குடியிருப்பாளருக்கும் வெளிப்படையான தங்குமிடம்',
  'home.tenants.point1': 'தெளிவான மாதாந்திர வாடகை விவரம், வைப்பு பதிவுகள் மற்றும் விதிகள்.',
  'home.tenants.point2': 'வாட்ஸ்அப் செய்திகள் காணாமல் போகாமல் விரைவான பழுதுபார்ப்பு பதிவு.',
  'home.tenants.point3': 'இந்தியா முழுவதும் உள்ள குடியிருப்பாளர்களுக்கான பன்மொழி ஆதரவு.',

  // Pricing Preview & Page
  'pricing.eyebrow': 'வெளிப்படையான திட்டங்கள்',
  'pricing.title': 'வளரும் பிஜி வணிகங்களுக்கான எளிய விலை',
  'pricing.subtitle':
    'இந்திய ரூபாயில் திட்டமிடப்பட்ட கட்டம் 1 சந்தா முன்னோட்டம். முன்கூட்டிய அணுகலுக்குத் தொடர்பு கொள்ளவும்.',
  'pricing.starter.name': 'ஸ்டார்ட்டர்',
  'pricing.starter.price': '999',
  'pricing.starter.desc': 'காகித பதிவேடுகளிலிருந்து மாறும் ஒற்றை பிஜி உரிமையாளர்களுக்கு.',
  'pricing.starter.f1': '1 பிஜி கட்டிடம் & 50 படுக்கைகள் வரை',
  'pricing.starter.f2': 'அறை, படுக்கை & குடியிருப்பாளர் பட்டியல்',
  'pricing.starter.f3': 'மாதாந்திர வாடகை & வைப்பு கண்காணிப்பு',
  'pricing.growth.name': 'வளர்ச்சி',
  'pricing.growth.price': '2499',
  'pricing.growth.desc': 'பணியாளர்களுடன் கூடிய பல தளம் அல்லது பல கிளை பிஜிக்களுக்கு.',
  'pricing.growth.f1': '5 பிஜி கட்டிடங்கள் & 300 படுக்கைகள் வரை',
  'pricing.growth.f2': 'வார்டன் & கணக்காளர்களுக்கான பங்கு அணுகல்',
  'pricing.growth.f3': 'செலவு கணக்கு & பராமரிப்பு பணிப்பாய்வு',
  'pricing.enterprise.name': 'பல கட்டிடத் திட்டம்',
  'pricing.enterprise.price': '4999',
  'pricing.enterprise.desc': 'பெரிய விடுதி சங்கிலிகள் மற்றும் கோ-லிவிங் நிறுவனங்களுக்கு.',
  'pricing.enterprise.f1': 'வரம்பற்ற கட்டிடங்கள் & தனிப்பயன் படுக்கை வரம்பு',
  'pricing.enterprise.f2': 'மையப்படுத்தப்பட்ட நிறுவன அறிக்கைகள்',
  'pricing.enterprise.f3': 'முன்னுரிமை அமைப்பு & பிரத்யேக ஆதரவு',
  'pricing.cta': 'முன்கூட்டிய அணுகலைக் கோருங்கள்',
  'pricing.popularBadge': 'மிகவும் பிரபலமானது',

  // FAQ
  'faq.eyebrow': 'அடிக்கடி கேட்கப்படும் கேள்விகள்',
  'faq.title': 'Roomorah குறித்து பிஜி உரிமையாளர்களின் கேள்விகளுக்கான பதில்கள்',
  'faq.q1': 'Roomorah யாருக்காக உருவாக்கப்பட்டது?',
  'faq.a1':
    'அறைகள், படுக்கைகள், குடியிருப்பாளர்கள் மற்றும் வாடகையை எளிதாக நிர்வகிக்க விரும்பும் இந்திய பிஜி உரிமையாளர்கள் மற்றும் விடுதி மேலாளர்களுக்காக Roomorah உருவாக்கப்பட்டது.',
  'faq.q2': 'தொழில்நுட்ப அனுபவம் இல்லாத பணியாளர்கள் இதைப் பயன்படுத்த முடியுமா?',
  'faq.a2':
    'ஆம். எளிய அமைப்புடன் ஆங்கிலம், தமிழ் மற்றும் இந்தி மொழிகளில் செயல்படுவதால் உரிமையாளர்களும் வார்டன்களும் எளிதாகப் பயன்படுத்தலாம்.',
  'faq.q3': 'உள்நுழைவு மற்றும் முழு பிஜி மேலாண்மை இப்போது செயல்படுகிறதா?',
  'faq.a3':
    'இது கட்டம் 1 (அடித்தளம், வடிவமைப்பு அமைப்பு, SEO மற்றும் API மையம்) ஆகும். உள்நுழைவு மற்றும் முழு கணக்கு வசதிகள் அடுத்த கட்டங்களில் வெளியாகும்.',
  'faq.q4': 'வெவ்வேறு பிஜி நிறுவனங்களின் தரவு எவ்வாறு பாதுகாக்கப்படுகிறது?',
  'faq.a4':
    'Roomorah பல-வாடகை அமைப்பாக வடிவமைக்கப்பட்டுள்ளது; ஒவ்வொரு நிறுவனத்தின் தரவும் பின்தளத்தில் தனித்தனியாகப் பாதுகாக்கப்படுகிறது.',

  // Final CTA & Footer
  'home.finalCta.title': 'உங்கள் பிஜி செயல்பாடுகளை நவீனமயமாக்கத் தயாரா?',
  'home.finalCta.subtitle':
    'கட்டம் 2 முன்கூட்டிய அணுகலுக்கு எங்கள் குழுவைத் தொடர்பு கொள்ளவும் அல்லது அம்சங்களை இன்றே ஆராயவும்.',
  'footer.description':
    'இந்திய பிஜி உரிமையாளர்கள், வார்டன்கள் மற்றும் வளரும் தங்குமிட வணிகங்களுக்கான நவீன பிஜி மேலாண்மை SaaS தளம்.',
  'footer.product': 'தயாரிப்பு',
  'footer.company': 'நிறுவனம்',
  'footer.legal': 'சட்ட விதிகள்',
  'footer.account': 'கணக்கு',
  'footer.copyright': '© {{year}} Roomorah. அனைத்து உரிமைகளும் பாதுகாக்கப்பட்டவை.',

  // Features page
  'features.hero.title': 'பிஜி செயல்பாடுகளுக்காக உருவாக்கப்பட்ட அம்சங்கள்',
  'features.hero.subtitle':
    'படுக்கைகள், பகிர்வு அறைகள், மாதாந்திர வாடகை மற்றும் பணியாளர் ஒருங்கிணைப்பை மையமாகக் கொண்டு ஒவ்வொரு பணிப்பாய்வும் வடிவமைக்கப்பட்டுள்ளது.',
  'features.filter.all': 'அனைத்தும்',
  'features.filter.operations': 'செயல்பாடுகள்',
  'features.filter.finance': 'நிதி',
  'features.filter.platform': 'தளம்',

  // PG Management page
  'pgPage.hero.title': 'இந்தியாவிற்கான முழுமையான பிஜி மேலாண்மை மென்பொருள்',
  'pgPage.hero.subtitle':
    'இரு மற்றும் மூன்று பகிர்வு படுக்கை கண்காணிப்பிலிருந்து மாதாந்திர வாடகை வசூல் வரை உங்கள் பிஜியை நம்பிக்கையுடன் நிர்வகிக்கவும்.',
  'pgPage.workflow.title': 'உண்மையான இந்திய பிஜி பணிப்பாய்வுகளுக்கு ஏற்ப உருவாக்கப்பட்டது',
  'pgPage.workflow.item1.title': 'தளம், அறை & படுக்கை அமைப்பு',
  'pgPage.workflow.item1.desc':
    'பல கட்டிடங்கள், தளங்கள், அறை பகிர்வு மற்றும் தனிப்பட்ட படுக்கை நிலைகளைத் தெளிவாக அமைக்கவும்.',
  'pgPage.workflow.item2.title': 'நெகிழ்வான வாடகை & வைப்பு விதிகள்',
  'pgPage.workflow.item2.desc':
    'முன்பணம், மாதாந்திர வாடகை தேதிகள், மின் கட்டண சரிசெய்தல் மற்றும் கட்டண வரலாற்றைக் கண்காணிக்கவும்.',
  'pgPage.workflow.item3.title': 'தெளிவான பணியாளர் பொறுப்புகள்',
  'pgPage.workflow.item3.desc':
    'உரிமையாளர், மேலாளர், கணக்காளர் மற்றும் வார்டன் பொறுப்புகளுக்கு இடையே தெளிவான எல்லைகளை அமைக்கவும்.',

  // About page
  'about.hero.title': 'பிஜி வணிகங்களுக்கு அமைதியான ஒழுங்கைக் கொண்டுவர உருவாக்கப்பட்டது',
  'about.hero.subtitle':
    'ஐந்து நோட்டுப் புத்தகங்களையும் பல சாட் குழுக்களையும் நிர்வகிக்காமல் ஒரு பிஜியை நடத்த வேண்டும் என்பதே எங்கள் நோக்கம்.',
  'about.mission.title': 'எங்கள் இலக்கு',
  'about.mission.desc':
    'முதலில் இந்திய பிஜி தங்குமிடங்களின் படுக்கை இருப்பு, குடியிருப்பாளர் பதிவு மற்றும் வாடகைத் தெளிவைத் தீர்த்து, பின்னர் விடுதிகளுக்கும் விரிவடைகிறோம்.',
  'about.principles.title': 'தயாரிப்பு கொள்கைகள்',
  'about.principles.p1': 'தொழில்நுட்பம் தெரியாத உரிமையாளர்களுக்கும் எளிய தெளிவு.',
  'about.principles.p2': 'நிறுவன வாரியான கடுமையான தரவு பாதுகாப்பு.',
  'about.principles.p3': 'ஆங்கிலம், தமிழ் மற்றும் இந்தி ஆகிய பிராந்திய மொழி ஆதரவு.',

  // Contact page & form
  'contact.hero.title': 'Roomorah குழுவுடன் பேசுங்கள்',
  'contact.hero.subtitle':
    'உங்கள் பிஜியை நிர்வகிப்பது அல்லது கட்டம் 2 முன்கூட்டிய அணுகலில் இணைவது குறித்து கேள்விகள் உள்ளதா? எங்களுக்குச் செய்தி அனுப்புங்கள்.',
  'contact.form.fullName': 'முழு பெயர்',
  'contact.form.fullNamePlaceholder': 'எ.கா. கார்த்திக் சுப்பிரமணியன்',
  'contact.form.email': 'மின்னஞ்சல் முகவரி',
  'contact.form.emailPlaceholder': 'you@example.in',
  'contact.form.phone': 'தொலைபேசி எண் (விருப்பம்)',
  'contact.form.phonePlaceholder': '+91 9876543210',
  'contact.form.propertyCount': 'பிஜி கட்டிடங்களின் எண்ணிக்கை',
  'contact.form.propertyCountPlaceholder': 'எண்ணிக்கையைத் தேர்ந்தெடுக்கவும்',
  'contact.form.city': 'நகரம் (விருப்பம்)',
  'contact.form.cityPlaceholder': 'எ.கா. சென்னை, பெங்களூரு, கோவை',
  'contact.form.message': 'நாங்கள் எவ்வாறு உதவ முடியும்?',
  'contact.form.messagePlaceholder': 'உங்கள் பிஜி கட்டிடம் மற்றும் தேவைகளைப் பற்றித் தெரிவிக்கவும்...',
  'contact.form.submit': 'செய்தி அனுப்பு',
  'contact.form.submitting': 'அனுப்புகிறது...',
  'contact.form.successTitle': 'விசாரணை பெறப்பட்டது',
  'contact.form.successDesc':
    'தொடர்பு கொண்டதற்கு நன்றி. உங்கள் குறிப்பு எண் {{referenceId}}. எங்கள் குழு மின்னஞ்சல் மூலம் தொடர்பு கொள்ளும்.',
  'contact.form.errorTitle': 'விசாரணையைச் சமர்ப்பிக்க முடியவில்லை',
  'contact.form.errorDesc': 'உங்கள் இணைய இணைப்பைச் சரிபார்த்து சிறிது நேரத்தில் மீண்டும் முயற்சிக்கவும்.',

  // Help / FAQ page
  'help.hero.title': 'உதவி மையம் & அடிக்கடி கேட்கப்படும் கேள்விகள்',
  'help.hero.subtitle':
    'Roomorah கட்டம் 1, வரவிருக்கும் தொகுதிகள், மொழி ஆதரவு மற்றும் பாதுகாப்பு குறித்த தெளிவான பதில்கள்.',
  'help.searchPlaceholder': 'கேள்விகளைத் தேடுங்கள்...',
  'help.emptyTitle': 'பொருத்தமான கேள்விகள் இல்லை',
  'help.emptyDesc': 'தேடல் வார்த்தையை மாற்றவும் அல்லது எங்கள் குழுவைத் தொடர்பு கொள்ளவும்.',

  // Auth placeholders
  'auth.phaseNoticeBadge': 'கட்டம் 2-ல் வருகிறது',
  'auth.login.title': 'Roomorah-இல் உள்நுழையவும்',
  'auth.login.subtitle': 'கணக்கு அங்கீகாரம் மற்றும் நிறுவனப் பணியிடங்கள் கட்டம் 2-ல் செயல்படுத்தப்படும்.',
  'auth.login.notice':
    'கட்டம் 1-இல் பொது இணையதளம், வடிவமைப்பு அமைப்பு மற்றும் API அடித்தளம் மட்டுமே உள்ளன. உள்நுழைவு கட்டம் 2-ல் திறக்கப்படும்.',
  'auth.login.email': 'மின்னஞ்சல்',
  'auth.login.password': 'கடவுச்சொல்',
  'auth.login.previewValidate': 'உள்ளீட்டு வடிவத்தைச் சரிபார்க்கவும்',
  'auth.login.noAccount': 'Roomorah-க்கு புதியவரா?',
  'auth.register.title': 'உங்கள் Roomorah நிறுவனத்தை உருவாக்குங்கள்',
  'auth.register.subtitle': 'பிஜி உரிமையாளர் பதிவு கட்டம் 2-ல் பல-வாடகை பணியிடங்களுடன் திறக்கப்படும்.',
  'auth.register.notice':
    'கணக்கு பதிவு தற்போது கட்டம் 1 முன்னோட்டமாகும். கீழே விவரங்களைச் சரிபார்க்கலாம் அல்லது முன்கூட்டிய அணுகலுக்குத் தொடர்பு கொள்ளலாம்.',
  'auth.register.ownerName': 'உரிமையாளர் முழு பெயர்',
  'auth.register.orgName': 'பிஜி / நிறுவனப் பெயர்',
  'auth.register.phone': 'கைபேசி எண்',
  'auth.register.city': 'நகரம்',
  'auth.register.hasAccount': 'ஏற்கனவே கணக்கு உள்ளதா?',
  'auth.previewValidatedToast': 'உள்ளீட்டு வடிவம் சரியாக உள்ளது. முழு கணக்கு வசதி கட்டம் 2-ல் வரும்.',

  // Legal & 404
  'privacy.title': 'தனியுரிமைக் கொள்கை',
  'privacy.subtitle': 'Roomorah எவ்வாறு தகவல்களைப் பொறுப்புடன் கையாள்கிறது.',
  'terms.title': 'விதிமுறைகள் & நிபந்தனைகள்',
  'terms.subtitle': 'Roomorah இணையதளம் மற்றும் தளத்தைப் பயன்படுத்துவதற்கான வழிகாட்டுதல்கள்.',
  'notFound.code': '404',
  'notFound.title': 'பக்கம் கிடைக்கவில்லை',
  'notFound.subtitle': 'நீங்கள் தேடும் பக்கம் இல்லை அல்லது வேறு முகவரிக்கு மாற்றப்பட்டிருக்கலாம்.',

  // Validation keys
  'validation.fullNameMin': 'உங்கள் பெயருக்கு குறைந்தது 2 எழுத்துகளாவது உள்ளிடவும்.',
  'validation.fullNameMax': 'பெயர் 100 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.',
  'validation.emailInvalid': 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்.',
  'validation.phoneInvalid': 'சரியான 10 இலக்க இந்திய கைபேசி எண்ணை உள்ளிடவும்.',
  'validation.messageMin': 'உங்கள் விசாரணையைக் குறைந்தது 10 எழுத்துகளில் விவரிக்கவும்.',
  'validation.messageMax': 'செய்தி 2000 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.',
  'validation.passwordMin': 'கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்.',
  'validation.passwordMax': 'கடவுச்சொல் 128 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.',
  'validation.passwordRequired': 'உங்கள் கடவுச்சொல்லை உள்ளிடவும்.',
  'validation.confirmPasswordRequired': 'உங்கள் கடவுச்சொல்லை உறுதிப்படுத்தவும்.',
  'validation.passwordsMismatch': 'கடவுச்சொற்கள் பொருந்தவில்லை.',
  'validation.acceptTermsRequired': 'தொடர விதிமுறைகள் மற்றும் தனியுரிமைக் கொள்கையை ஏற்கவும்.',
  'validation.tokenInvalid': 'சரியான சரிபார்ப்பு அல்லது மீட்டமைப்பு டோக்கனை உள்ளிடவும்.',
  'validation.organizationNameMin': 'உங்கள் பிஜி பெயருக்கு குறைந்தது 2 எழுத்துகள் உள்ளிடவும்.',
  'validation.organizationNameMax': 'நிறுவனப் பெயர் 160 எழுத்துகளுக்கு மிகாமல் இருக்க வேண்டும்.',
  'validation.cityMin': 'உங்கள் நகரத்தின் பெயரை உள்ளிடவும்.',
  'validation.roleIdInvalid': 'சரியான பங்கைத் தேர்ந்தெடுக்கவும்.',
  'validation.atLeastOneField': 'குறைந்தது ஒரு புலத்தையாவது புதுப்பிக்கவும்.',

  // Phase 2 Auth & Workspace UI
  'auth.login.realSubtitle': 'உங்கள் பிஜி கட்டிடங்கள், பணியாளர்கள் மற்றும் செயல்பாடுகளை நிர்வகிக்க உள்நுழையவும்.',
  'auth.login.submit': 'உள்நுழைக',
  'auth.login.submitting': 'உள்நுழைகிறது...',
  'auth.login.forgotLink': 'கடவுச்சொல்லை மறந்துவிட்டீர்களா?',
  'auth.login.failed': 'உள்நுழைய முடியவில்லை. மின்னஞ்சல் மற்றும் கடவுச்சொல்லைச் சரிபார்க்கவும்.',
  'auth.register.realSubtitle': 'உங்கள் Roomorah கணக்கை உருவாக்கி முதல் பிஜி நிறுவனத்தைத் தொடங்குங்கள்.',
  'auth.register.confirmPassword': 'கடவுச்சொல்லை உறுதிப்படுத்துக',
  'auth.register.acceptTerms': 'விதிமுறைகள் மற்றும் தனியுரிமைக் கொள்கையை நான் ஏற்கிறேன்.',
  'auth.register.submit': 'கணக்கு உருவாக்க',
  'auth.register.submitting': 'கணக்கு உருவாக்கப்படுகிறது...',
  'auth.register.failed': 'பதிவை முடிக்க முடியவில்லை.',
  'auth.register.optionalOrg': 'முதல் பிஜி / நிறுவனப் பெயர் (விருப்பம்)',
  'auth.forgot.title': 'கடவுச்சொல்லை மறந்துவிட்டீர்களா?',
  'auth.forgot.subtitle':
    'உங்கள் கணக்கு மின்னஞ்சலை உள்ளிடவும்; ஒருமுறை பயன்படுத்தும் மீட்டமைப்பு இணைப்பை அனுப்புவோம்.',
  'auth.forgot.submit': 'மீட்டமைப்பு இணைப்பை அனுப்பு',
  'auth.forgot.sent': 'அந்த மின்னஞ்சலுடன் கணக்கு இருந்தால், மீட்டமைப்பு இணைப்பு அனுப்பப்பட்டுள்ளது.',
  'auth.reset.title': 'புதிய கடவுச்சொல்லை அமைக்கவும்',
  'auth.reset.subtitle': 'மீட்டமைப்பு டோக்கனை உள்ளிட்டு புதிய கடவுச்சொல்லைத் தேர்ந்தெடுக்கவும்.',
  'auth.reset.token': 'மீட்டமைப்பு டோக்கன்',
  'auth.reset.newPassword': 'புதிய கடவுச்சொல்',
  'auth.reset.submit': 'கடவுச்சொல்லை மீட்டமைக்கவும்',
  'auth.reset.success': 'உங்கள் கடவுச்சொல் புதுப்பிக்கப்பட்டது. இப்போது உள்நுழையலாம்.',
  'auth.verify.title': 'உங்கள் மின்னஞ்சலைச் சரிபார்க்கவும்',
  'auth.verify.subtitle': 'பதிவுக்குப் பிறகு அனுப்பப்பட்ட சரிபார்ப்பு டோக்கன் மூலம் மின்னஞ்சலை உறுதிப்படுத்தவும்.',
  'auth.verify.token': 'சரிபார்ப்பு டோக்கன்',
  'auth.verify.submit': 'மின்னஞ்சலைச் சரிபார்',
  'auth.verify.resend': 'சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பு',
  'auth.verify.success': 'உங்கள் மின்னஞ்சல் முகவரி சரிபார்க்கப்பட்டது.',
  'auth.verify.resent': 'கணக்கு சரிபார்க்கப்படாமல் இருந்தால் புதிய சரிபார்ப்பு மின்னஞ்சல் அனுப்பப்படும்.',
  'auth.sessionExpired': 'உங்கள் அமர்வு காலாவதியானது. மீண்டும் உள்நுழையவும்.',
  'auth.logout': 'வெளியேறு',
  'auth.logoutAll': 'அனைத்து சாதனங்களிலிருந்தும் வெளியேறு',

  // Authenticated Workspace
  'workspace.nav.dashboard': 'முகப்புப் பலகை',
  'workspace.nav.organizations': 'நிறுவனங்கள்',
  'workspace.nav.team': 'குழு & பங்குகள்',
  'workspace.nav.settings': 'கணக்கு அமைப்புகள்',
  'workspace.org.label': 'செயலில் உள்ள நிறுவனம்',
  'workspace.org.switch': 'நிறுவனத்தை மாற்று',
  'workspace.org.createTitle': 'புதிய பிஜி நிறுவனத்தை உருவாக்கு',
  'workspace.org.name': 'நிறுவனப் பெயர்',
  'workspace.org.businessType': 'தங்குமிட வகை',
  'workspace.org.createBtn': 'நிறுவனத்தை உருவாக்கு',
  'workspace.org.createdToast': 'நிறுவனம் உருவாக்கப்பட்டு தேர்ந்தெடுக்கப்பட்டது.',
  'workspace.org.switchedToast': 'செயலில் உள்ள நிறுவனம் மாற்றப்பட்டது.',
  'workspace.dashboard.title': '{{orgName}} பணியிடத்திற்கு வரவேற்கிறோம்',
  'workspace.dashboard.subtitle': 'உங்கள் பல-வாடகை Roomorah பணியிடம் பாதுகாப்பாக செயல்படுகிறது.',
  'workspace.dashboard.roleLabel': 'செயலில் உள்ள பங்கு',
  'workspace.dashboard.emailStatus': 'மின்னஞ்சல் நிலை',
  'workspace.dashboard.verified': 'சரிபார்க்கப்பட்டது',
  'workspace.dashboard.unverified': 'சரிபார்க்கப்படவில்லை',
  'workspace.dashboard.permissionsTitle': 'வழங்கப்பட்ட அனுமதிகள்',
  'workspace.team.title': 'நிறுவன உறுப்பினர்கள் & RBAC',
  'workspace.team.subtitle': 'செயலில் உள்ள நிறுவனத்திற்குள் பங்குகளை நிர்வகிக்கவும்.',
  'workspace.team.roleUpdated': 'உறுப்பினர் பங்கு புதுப்பிக்கப்பட்டு தணிக்கை செய்யப்பட்டது.',
  'workspace.settings.title': 'கணக்கு & நிறுவன அமைப்புகள்',
  'workspace.settings.subtitle':
    'உங்கள் சுயவிவரம், பாதுகாப்பு அமர்வுகள் மற்றும் நிறுவன விவரங்களை நிர்வகிக்கவும்.',
  'workspace.settings.saveOrg': 'நிறுவனத்தைச் சேமி',
  'workspace.settings.orgSaved': 'நிறுவன விவரங்கள் புதுப்பிக்கப்பட்டன.',
  'workspace.unauthorized.title': 'அணுகல் மறுக்கப்பட்டது',
  'workspace.unauthorized.subtitle':
    'செயலில் உள்ள நிறுவனத்தில் இந்தப் பகுதியைப் பார்க்க உங்களுக்கு அனுமதி இல்லை.',
  'seo.forgotPassword.title': 'கடவுச்சொல் மறந்தது — Roomorah',
  'seo.forgotPassword.description': 'உங்கள் Roomorah கணக்கிற்கான கடவுச்சொல் மீட்டமைப்பு இணைப்பைக் கோரவும்.',
  'seo.resetPassword.title': 'கடவுச்சொல்லை மீட்டமைக்கவும் — Roomorah',
  'seo.resetPassword.description': 'உங்கள் Roomorah கணக்கிற்கு புதிய கடவுச்சொல்லை அமைக்கவும்.',
  'seo.verifyEmail.title': 'மின்னஞ்சல் சரிபார்ப்பு — Roomorah',
  'seo.verifyEmail.description': 'Roomorah-இல் உங்கள் மின்னஞ்சல் முகவரியைச் சரிபார்க்கவும்.',
  'seo.workspace.title': 'பணியிடம் — Roomorah',
  'seo.workspace.description': 'Roomorah பிஜி செயல்பாட்டுப் பணியிடம்.',

  // SEO titles & descriptions
  'seo.home.title': 'Roomorah — இந்தியாவிற்கான ஸ்மார்ட் பிஜி மேலாண்மை மென்பொருள்',
  'seo.home.description':
    'இந்திய பிஜி உரிமையாளர்களுக்காக உருவாக்கப்பட்ட ஒரே எளிய தளத்தில் அறைகள், படுக்கைகள், குடியிருப்பாளர்கள் மற்றும் வாடகையை நிர்வகிக்கவும்.',
  'seo.features.title': 'அம்சங்கள் — Roomorah பிஜி மேலாண்மை மென்பொருள்',
  'seo.features.description':
    'அறை மற்றும் படுக்கை பட்டியல், குடியிருப்பாளர் பதிவுகள், வாடகை கண்காணிப்பு மற்றும் பங்கு அடிப்படையிலான அணுகலைப் பாருங்கள்.',
  'seo.pgManagement.title': 'பிஜி மேலாண்மை மென்பொருள் இந்தியா — Roomorah',
  'seo.pgManagement.description':
    'இந்திய பிஜி மற்றும் விடுதி உரிமையாளர்களுக்கான பிரத்யேக மென்பொருள். அறை ஒதுக்கீடு மற்றும் வாடகை வசூலை எளிதாக்குங்கள்.',
  'seo.pricing.title': 'விலை — Roomorah பிஜி மேலாண்மை திட்டங்கள்',
  'seo.pricing.description':
    'ஒற்றை பிஜி உரிமையாளர்கள் மற்றும் பல கட்டிட விடுதி நிறுவனங்களுக்கான வெளிப்படையான இந்திய ரூபாய் சந்தா திட்டங்கள்.',
  'seo.about.title': 'எங்களைப் பற்றி — Roomorah நவீன பிஜி தளம்',
  'seo.about.description':
    'காகித பதிவேடுகளுக்குப் பதிலாக பாதுகாப்பான பன்மொழி SaaS தளத்தை Roomorah எவ்வாறு வழங்குகிறது என்பதை அறிக.',
  'seo.contact.title': 'Roomorah தொடர்பு — முன்கூட்டிய அணுகல் & ஆதரவு',
  'seo.contact.description':
    'கட்டம் 2 முன்கூட்டிய அணுகல் மற்றும் பிஜி மேலாண்மை விசாரணைகளுக்கு Roomorah குழுவைத் தொடர்பு கொள்ளுங்கள்.',
  'seo.help.title': 'உதவி & கேள்விகள் — Roomorah பிஜி மேலாண்மை',
  'seo.help.description':
    'Roomorah அம்சங்கள், தமிழ் மற்றும் இந்தி மொழி ஆதரவு மற்றும் தரவு பாதுகாப்பு குறித்த கேள்விகள்.',
  'seo.login.title': 'உள்நுழைக (கட்டம் 2 முன்னோட்டம்) — Roomorah',
  'seo.login.description': 'Roomorah உள்நுழைவு முன்னோட்டப் பக்கம். முழு அங்கீகாரம் கட்டம் 2-ல் தொடங்கும்.',
  'seo.register.title': 'கணக்கு உருவாக்க (கட்டம் 2 முன்னோட்டம்) — Roomorah',
  'seo.register.description':
    'Roomorah-இல் பிஜி உரிமையாளர் பதிவு முன்னோட்டம். கட்டம் 2-ல் முழு சேர்க்கை திறக்கப்படும்.',
  'seo.privacy.title': 'தனியுரிமைக் கொள்கை — Roomorah',
  'seo.privacy.description': 'Roomorah தனியுரிமைக் கொள்கை மற்றும் தரவு பாதுகாப்பு விவரங்கள்.',
  'seo.terms.title': 'விதிமுறைகள் & நிபந்தனைகள் — Roomorah',
  'seo.terms.description': 'Roomorah இணையதளம் மற்றும் தள பயன்பாட்டு விதிமுறைகள்.',
  'seo.notFound.title': 'பக்கம் கிடைக்கவில்லை (404) — Roomorah',
  'seo.notFound.description': 'கோரப்பட்ட Roomorah பக்கம் கிடைக்கவில்லை.',

  // Mobile specific
  'mobile.welcome.title': 'உங்கள் பிஜியை எங்கிருந்தும் நிர்வகிக்கவும்',
  'mobile.welcome.subtitle':
    'அறை இருப்பு, குடியிருப்பாளர் பதிவுகள் மற்றும் வாடகைத் தெளிவை Roomorah எளிய நேட்டிவ் மொபைல் செயலியில் வழங்குகிறது.',
  'mobile.home.title': 'பணியிட சுருக்கம்',
  'mobile.home.phaseBanner': 'கட்டம் 1 மொபைல் அடித்தளம் — நேரடி API இணைப்பு & விருப்பத்தேர்வுகள்',
  'mobile.home.apiStatus': 'API இணைப்பு நிலை',
  'mobile.home.checkConnection': 'API நிலையைச் சரிபார்க்கவும்',
  'mobile.home.checking': 'சேவையக நிலையைச் சரிபார்க்கிறது...',
  'mobile.home.connected': 'Roomorah API உடன் இணைக்கப்பட்டது ({{version}})',
  'mobile.home.disconnected': 'API சேவையகத்தை இப்போது அணுக முடியவில்லை.',
  'mobile.settings.title': 'தோற்றம் & மொழி',
  'mobile.tabs.home': 'முகப்பு',
  'mobile.tabs.login': 'உள்நுழைக',
  'mobile.tabs.register': 'பதிவு',
};
