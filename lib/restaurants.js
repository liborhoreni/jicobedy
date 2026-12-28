// `id` se ukládá lidem v prohlížeči (skryté restaurace), proto se nesmí měnit.
// `kde` = tvar do věty "mají dnes …", používá ho poradce.
const RESTAURANTS = [
  { id: '8518', name: 'Kancl Bistro', kde: 'v Kancl Bistru', slug: 'kancl-bistro', logo: '/logos/kancl.jpg', sourceUrl: 'https://www.facebook.com/p/KANCL-bistro-100089043302243/' },
  { id: '4931', name: 'Jídelna CEITEC', kde: 'v Jídelně CEITEC', slug: 'cook-point', logo: '/logos/cookpoint.jpg', sourceUrl: 'https://www.cookpoint.cz/' },
  { id: 'bistro22', name: 'Bistro 22', kde: 'v Bistru 22', slug: 'bistro-22', logo: '/logos/bistro22.jpg', sourceUrl: 'https://bistro22.cz/' },
  { id: 'qwerty', name: 'QWERTY', kde: 'v QWERTY', slug: 'qwerty', logo: '/logos/qwerty.png', sourceUrl: 'https://qwerty-restaurant--catering3.webnode.cz/menu/' },
  { id: '3884', name: "Jean Paul's", kde: "v Jean Paul's", slug: 'jean-pauls', logo: '/logos/jeanpauls.jpg', sourceUrl: 'https://www.jpbistro.cz/technologicky-park/' },
];

export default RESTAURANTS;
