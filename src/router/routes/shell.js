// App-shell routes: auth entry, home, current-user, and error pages.
// The catch-all (/:pathMatch) lives in ../index.js so it always sorts last.
const Login = () => import('../../pages/Login.vue');
const Home = () => import('../../pages/Home.vue');
const Me = () => import('../../pages/Me.vue');
const Forbidden = () => import('../../pages/Forbidden.vue');
const B2bLogin = () => import('../../pages/Auth/B2bLogin.vue');
const OnlineUsers = () => import('../../pages/Users/OnlineUsers.vue');

export default [
    { path: '/login', name: 'login', component: Login, meta: { public: true } },
    { path: '/', name: 'home', component: Home },
    // The B2B app (b2b.astravel.com) signs its users in here with their CSRM account.
    { path: '/b2b-login', name: 'b2b-login', component: B2bLogin },
    // Same page under the OAuth-style path the B2B app may use (client_id, scope
    // and response_type are ignored).
    { path: '/oauth/authorize', name: 'b2b-oauth-authorize', component: B2bLogin },
    { path: '/online-users', name: 'online-users', component: OnlineUsers },
    { path: '/me', name: 'me', component: Me },
    { path: '/403', name: 'forbidden', component: Forbidden },
];
