import './styles.css';
import './bootstrap-init.js';
import { Wizard } from './wizard.js';
import { getUserInfo } from './api.js';

let shibbolethUser = 'mcollins@gpinet.com';
const CRED = 'cred_location_storage';
let credentials = JSON.parse(window.localStorage.getItem(CRED));
let subscriber = await getUserInfo(credentials, { subscriber_id: shibbolethUser });

// Put logged-in user name if you have it
const userName = document.getElementById('user-name');
if (userName) userName.textContent = subscriber.firstName || 'Guest';

const wizard = new Wizard(subscriber);
wizard.init();
