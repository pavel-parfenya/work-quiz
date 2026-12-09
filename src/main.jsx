import { Theme } from '@radix-ui/themes';
import { setNonce } from 'get-nonce';
import { createRoot } from 'react-dom/client';
import '@radix-ui/themes/styles.css';
import '../public/style.css';
import '../public/game.css';
import '../public/viewport.css';
import '../public/question-form.css';
import '../public/photo-crop.css';
import '../public/admin.css';
import { Admin } from './admin-view.jsx';
import { Game } from './game-view.jsx';
import { QuestionForm } from './question-form.jsx';
import { watchViewport } from '../public/viewport.js';

const page = window.location.pathname;
const preview = page === '/preview' || (
  page === '/' && window.parent !== window && new URLSearchParams(window.location.search).has('preview')
);
const isForm = page === '/' && !preview;
const screen = page === '/screen';
const admin = page === '/admin' || page.startsWith('/admin/');
const title = admin ? 'Кабинет администратора' : isForm ? 'Добавить вопрос' : screen ? 'Общий экран' : 'Игра';
document.title = `${title} · Новогодний квиз Foundevs`;
document.body.className = admin ? 'admin-page' : isForm ? 'question-form-page' : `${screen ? 'screen' : 'play'}-page question-surface`;
setNonce(document.getElementById('quiz-client').nonce);
if (!admin) watchViewport(window);

createRoot(document.getElementById('root')).render(
  <Theme appearance="dark" accentColor="violet" grayColor="mauve" hasBackground={false} className="quiz-root">
    {!admin && !isForm && <img className="site-scene" src="/gift-race.jpg" alt="" />}
    {admin ? <Admin questionId={page.split('/')[3]} />
      : isForm ? <QuestionForm /> : <Game screen={screen} preview={preview} />}
  </Theme>,
);
