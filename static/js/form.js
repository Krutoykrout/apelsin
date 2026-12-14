// ===== Phone Mask =====
class InputTelephon {
    #_eventsInput = ['focus', 'blur', 'keydown', 'input', 'paste']
    #_inputs = []
    #_regExpMask = /\D/g
    #_searchInputPattern = 'input[data-tel-input]'

    constructor(options = {}) {
        this.isInitInstance = Object.prototype.hasOwnProperty.call(options, 'init') ? options.init : true
        this._eventsInput = Object.prototype.hasOwnProperty.call(options, 'events') ? options.events : this._eventsInput
        this._inputs = Object.prototype.hasOwnProperty.call(options, 'fields') ? options.fields : this._inputs
        this._searchInputPattern = Object.prototype.hasOwnProperty.call(options, 'patternNodeInput') ? options.patternNodeInput : this._searchInputPattern

        if (this.isInitInstance)
            this.install()
    }

    set _inputs($nodes = []) { this.#_inputs = $nodes }
    get _inputs() { return this.#_inputs }
    get _eventsInput() { return this.#_eventsInput }
    set _eventsInput(arr = []) { this.#_eventsInput = arr }
    get _searchInputPattern() { return this.#_searchInputPattern }
    set _searchInputPattern(patternStr) { this.#_searchInputPattern = patternStr }
    get maskField() { return this.#_regExpMask }

    install() {
        if (!this._inputs.length) {
            this._inputs = document.querySelectorAll(this._searchInputPattern)
        }
        if (this._inputs.length)
            this.subscribeEventsOnTheInput()
    }

    getInputNumbersValue($field) {
        return $field.value.replace(this.maskField, '');
    }

    handlerKeydown(e) {
        const $fieldValue = e.target.value.replace(this.maskField, '');
        if (e.keyCode === 8 && $fieldValue.length === 1) {
            e.target.value = "";
        }
    }

    handlerFocus(e) {
        e.target.placeholder = '+7 (999) 999-99-99'
    }

    handlerBlur(e) {
        e.target.placeholder = 'Введите телефон'
    }

    handlerInput(e) {
        const $field = e.target;
        let inputNumbersValue = this.getInputNumbersValue($field);
        const selectionStart = $field.selectionStart;
        let formattedInputValue = "";

        if (!inputNumbersValue) return $field.value = "";

        if ($field.value.length != selectionStart) {
            if (e.data && this.maskField.test(e.data)) {
                $field.value = inputNumbersValue;
            }
            return;
        }

        if (["7", "8", "9"].includes(inputNumbersValue[0])) {
            if (inputNumbersValue[0] === "9") inputNumbersValue = `7${inputNumbersValue}`;

            let firstSymbols = (inputNumbersValue[0] === "8") ? "8" : "+7";
            formattedInputValue = $field.value = `${firstSymbols} `;

            if (inputNumbersValue.length > 1) {
                formattedInputValue += `(${inputNumbersValue.substring(1, 4)}`;
            }
            if (inputNumbersValue.length >= 5) {
                formattedInputValue += `) ${inputNumbersValue.substring(4, 7)}`;
            }
            if (inputNumbersValue.length >= 8) {
                formattedInputValue += `-${inputNumbersValue.substring(7, 9)}`;
            }
            if (inputNumbersValue.length >= 10) {
                formattedInputValue += `-${inputNumbersValue.substring(9, 11)}`;
            }
        } else {
            formattedInputValue = `+${inputNumbersValue.substring(0, 16)}`;
        }

        $field.value = formattedInputValue;
    }

    handlerPaste(e) {
        const $field = e.target;
        const inputNumbersValue = this.getInputNumbersValue($field);
        const pasted = e.clipboardData || window.clipboardData;

        if (pasted) {
            const pastedText = pasted.getData('Text');
            if (this.maskField.test(pastedText)) {
                $field.value = inputNumbersValue;
                return;
            }
        }
    }

    getMethodAtInstance(nameEvent) {
        const formatFirstSymbolOfStr = nameEvent.slice(0, 1).toUpperCase()
        const restOfTheLine = nameEvent.slice(1)
        const nameMethodAtClass = `handler${formatFirstSymbolOfStr}${restOfTheLine}`

        if (!this[nameMethodAtClass]) {
            return false
        } else {
            return this[nameMethodAtClass]
        }
    }

    subscribeEventsOnTheInput() {
        for (const $input of this._inputs) {
            if ($input.type !== 'tel') return

            for (const event of this._eventsInput) {
                const handlerMethod = this.getMethodAtInstance(event)
                if (typeof handlerMethod === 'function')
                    $input.addEventListener(event, handlerMethod.bind(this), false)
            }
        }
    }
}

// ===== Attribution and analytics =====
const UTM_KEYS = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'];
const UTM_STORAGE = 'apelsin_utm_v1';
function getAttribution() {
    const params = new URLSearchParams(location.search);
    const current = {};
    for (const key of UTM_KEYS) {
        const value = params.get(key);
        if (value) current[key] = value.slice(0,250);
    }
    try {
        if (Object.keys(current).length) {
            sessionStorage.setItem(UTM_STORAGE, JSON.stringify(current));
            return current;
        }
        return JSON.parse(sessionStorage.getItem(UTM_STORAGE) || '{}');
    } catch (_) { return current; }
}
const attribution = getAttribution();
function trackGoal(name, callback) {
    let completed = false;
    const done = () => { if (!completed) { completed = true; if (callback) callback(); } };
    if (callback) setTimeout(done, 850);
    try {
        if (typeof window.ym === 'function' && window.METRIKA_ID) {
            window.ym(window.METRIKA_ID, 'reachGoal', name, {}, done);
        } else { done(); }
    } catch (_) { done(); }
}
const RATE_LIMIT_KEY = 'apelsin_last_success_v2';
const RATE_LIMIT_MINUTES = 10;
let lastSuccess = 0;
function lastSubmission() {
    try { return Math.max(lastSuccess, Number(sessionStorage.getItem(RATE_LIMIT_KEY)) || 0); }
    catch (_) { return lastSuccess; }
}
function checkRateLimit() { return Date.now() - lastSubmission() >= RATE_LIMIT_MINUTES * 60000; }
function setRateLimit() {
    lastSuccess = Date.now();
    try { sessionStorage.setItem(RATE_LIMIT_KEY, String(lastSuccess)); } catch (_) {}
}
function getRemainingTime() { return Math.max(0, Math.ceil((RATE_LIMIT_MINUTES * 60000 - (Date.now() - lastSubmission())) / 60000)); }
let sending = false;

// ===== Show/Hide Messages =====
function showError(container, title, text) {
    const errorEl = container.querySelector('.error-message');
    if (!errorEl) return;

    const h5 = errorEl.querySelector('.error-text h5');
    const p = errorEl.querySelector('.error-text p');
    if (h5) h5.textContent = title;
    if (p) p.textContent = text;

    errorEl.style.display = 'block';
    requestAnimationFrame(() => {
        errorEl.classList.add('show');
    });

    setTimeout(() => {
        errorEl.classList.remove('show');
        setTimeout(() => { errorEl.style.display = 'none'; }, 400);
    }, 6000);
}

function showSuccess(container) {
    const form = container.querySelector('.application-form');
    const success = container.querySelector('.success-message');
    if (form) form.style.display = 'none';
    if (success) {
        success.style.display = 'block';
        requestAnimationFrame(() => {
            success.classList.add('show');
        });
    }
}

// ===== Popup Modal =====
function openModal() {
    const modal = document.getElementById('formModal');
    if (!modal) return;

    // If already submitted, show success in modal too
    if (!checkRateLimit()) {
        const formCard = modal.querySelector('.form-card');
        if (formCard) showSuccess(formCard);
    }

    modal.classList.add('open');
    trackGoal('form_open');
    document.body.style.overflow = 'hidden';
}

function closeModal() {
    const modal = document.getElementById('formModal');
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
}

// ===== Init Forms =====
function initForms() {
    document.querySelectorAll('[data-goal]').forEach(link => {
        link.addEventListener('click', () => trackGoal(link.dataset.goal));
    });
    // Phone mask
    new InputTelephon();

    // Popup open buttons — any link/button with data-open-form
    document.querySelectorAll('[data-open-form]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            openModal();
        });
    });

    // Popup close
    const modal = document.getElementById('formModal');
    if (modal) {
        modal.querySelector('.modal-close')?.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal.classList.contains('open')) closeModal();
        });
    }

    // Init all forms (popup + inline)
    const forms = document.querySelectorAll('.application-form');
    forms.forEach(form => {
        const submitButton = form.querySelector('button[type="submit"]');
        const formCard = form.closest('.form-card');

        let pendingId = null;
        let pendingSignature = null;
        // Check rate limit on load
        if (!checkRateLimit()) {
            showSuccess(formCard);
        }

        // Name — only letters and spaces
        const nameInput = form.querySelector('input[name="name"]');
        if (nameInput) {
            nameInput.addEventListener('input', () => {
                nameInput.value = nameInput.value.replace(/[^A-Za-zА-Яа-яЁё\s]/g, '');
            });
        }

        // City — only letters, spaces, dash
        const cityInput = form.querySelector('input[name="city"]');
        if (cityInput) {
            cityInput.addEventListener('input', () => {
                cityInput.value = cityInput.value.replace(/[^A-Za-zА-Яа-яЁё\s\-]/g, '');
            });
        }

        // Submit
        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            // Check privacy checkbox
            const privacyCheck = form.querySelector('input[name="privacy"]');
            if (privacyCheck && !privacyCheck.checked) {
                showError(formCard, 'Согласие обязательно', 'Подтвердите согласие с политикой конфиденциальности');
                return;
            }

            if (!checkRateLimit()) {
                const remaining = getRemainingTime();
                showError(formCard, 'Заявка уже отправлена', `Повторная отправка через ${remaining} мин.`);
                return;
            }

            // Validate fields
            const name = nameInput ? nameInput.value.trim() : '';
            const phone = form.querySelector('input[name="phone"]') ? form.querySelector('input[name="phone"]').value.trim() : '';
            const city = cityInput ? cityInput.value.trim() : '';

            if (!name || !phone || !city) {
                showError(formCard, 'Заполните все поля', 'Укажите имя, телефон и город');
                return;
            }

            const phoneDigits = phone.replace(/\D/g, '');
            if (phoneDigits.length < 11) {
                showError(formCard, 'Проверьте номер', 'Введите полный номер телефона');
                return;
            }

            if (sending) return;
            sending = true;
            trackGoal('form_submit');
            // Disable button
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = 'Отправка...';
                submitButton.style.opacity = '0.6';
            }

            const formData = new FormData(form);
            for (const key of UTM_KEYS) if (attribution[key]) formData.set(key, attribution[key]);
            const signature = JSON.stringify([name, phoneDigits, city]);
            if (signature !== pendingSignature) {
                pendingSignature = signature;
                pendingId = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null;
            }
            if (pendingId) formData.set('lead_id', pendingId);
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 45000);
            let accepted = false;
            try {
                const response = await fetch('/send', {method:'POST', body:formData, signal:controller.signal});
                const data = await response.json().catch(() => ({}));
                if (response.ok && data.status === 'ok') {
                    accepted = true;
                    setRateLimit();
                    if (!data.duplicate) trackGoal(data.delivered === false ? 'lead_delivery_pending' : 'lead_delivered');
                    showSuccess(formCard);
                    // Count a confirmed server acceptance, not a click or an HTTP 429.
                    const proceed = () => { window.location.assign('/connect'); };
                    trackGoal('sendlead', proceed);
                } else {
                    trackGoal('form_error');
                    if (response.status === 429) {
                        showError(formCard, 'Слишком много заявок', 'Подождите 10 минут и попробуйте снова');
                    } else if (response.status === 403) {
                        showError(formCard, 'Обновите страницу', 'Срок действия формы истёк. Обновите страницу и повторите отправку.');
                    } else {
                        showError(formCard, 'Произошла ошибка', 'Попробуйте ещё раз');
                    }
                }
            } catch (error) {
                trackGoal('form_error');
                showError(formCard, error.name === 'AbortError' ? 'Медленное соединение' : 'Произошла ошибка', 'Попробуйте снова или напишите нам в мессенджере.');
            } finally {
                clearTimeout(timeoutId);
                sending = false;
                if (!accepted && submitButton) {
                    submitButton.disabled = false;
                    submitButton.textContent = 'Отправить заявку';
                    submitButton.style.opacity = '1';
                    submitButton.style.cursor = 'pointer';
                }
            }
        });
    });
}

// Init on DOM ready
document.addEventListener("DOMContentLoaded", initForms);
