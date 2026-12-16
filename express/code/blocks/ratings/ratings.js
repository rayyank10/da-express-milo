import { getLibs, getFixedTopOffset, toClassName, getIconElementDeprecated, decorateButtonsDeprecated } from '../../scripts/utils.js';
import { splitAndAddVariantsWithDash } from '../../scripts/utils/decorate.js';
import {
  createStarRating,
  populateStars,
  RATINGS_CONFIG,
  hasRated,
  determineActionUsed,
  submitRating,
  buildSchema,
  fetchRatingsData,
  getAndValidateImsToken,
} from '../../scripts/utils/ratings-utils.js';

let createTag;
let getConfig;

// Initialize utils
import(`${getLibs()}/utils/utils.js`).then((utils) => {
  ({ createTag, getConfig } = utils);
});

export async function getCurrentRatingStars(ratingAverage = 5, ratingTotal = 0, showRatingAverage = false, votesText = 'votes') {
  const { stars } = await createStarRating({
    rating: ratingAverage,
    total: ratingTotal,
    showAverage: showRatingAverage,
    votesText,
  });
  return stars;
}

export default async function decorate(block) {
  splitAndAddVariantsWithDash(block);
  await Promise.all([import(`${getLibs()}/utils/utils.js`), decorateButtonsDeprecated(block)]).then(([utils]) => {
    ({ createTag, getConfig } = utils);
  });

  // Check for valid IMS token before showing ratings block
  const token = await getAndValidateImsToken('ratings block initialization');
  if (!token) {
    block.remove();
    return;
  }

  const rows = Array.from(block.children);
  if (!rows[1]) return;

  const authoredHeading = rows[0].querySelector('h1')
    ?? rows[0].querySelector('h2')
    ?? rows[0].querySelector('h3')
    ?? rows[0].querySelector('h4');
  const headingTag = authoredHeading ? authoredHeading.tagName : 'h3';
  const cta = rows[0].querySelector('a');
  const sheet = rows[1].firstElementChild.textContent.trim();
  const sheetCamelCase = sheet
    .replace(/(?:^\w|[A-Z]|\b\w)/g, (w, i) => (i === 0 ? w.toLowerCase() : w.toUpperCase()))
    .replace(/\s+|-+|\/+/g, '');

  const { replaceKeyArray } = await import(`${getLibs()}/features/placeholders.js`);
  const config = getConfig();
  const [ratings, labels, data] = await Promise.all([
    Promise.all(RATINGS_CONFIG.map(async (rating) => {
      const { ratingKey, textKey, inputKey } = rating;
      const [text, textareaLabel, textareaInside] = await replaceKeyArray(
        [ratingKey, textKey, inputKey],
        config,
      );
      return {
        ...rating, text, textareaLabel, textareaInside, img: getIconElementDeprecated(rating.img),
      };
    })),
    replaceKeyArray([
      'rating-submit',
      'rating-submission-title',
      'rating-submission-text',
      'rating-default-title',
      'rating-action-not-used',
      'rating-already-submitted-title',
      'rating-already-submitted-text',
      'rating-votes',
    ], config),
    fetchRatingsData(sheet),
  ]);
  const [
    submitButtonText, submissionTitle, submissionText, defaultTitle, actionNotUsedText,
    alreadySubmittedTitle, alreadySubmittedText, votesText,
  ] = labels;
  const { average: ratingAverage, total: ratingTotal, segments: actionSegments } = data ?? {};
  const actionTitle = authoredHeading ? authoredHeading.textContent.trim() : defaultTitle;
  const showRatingAverage = block.classList.contains('show-average')
    || (block.classList.contains('show') && block.classList.contains('average'));

  // Updates the front-end style of the slider.
  function updateSliderStyle(value) {
    const $input = block.querySelector('input[type=range]');
    const $tooltip = block.querySelector('.tooltip');
    const $sliderFill = block.querySelector('.slider-fill');
    const thumbWidth = 60;
    const pos = (value - $input.getAttribute('min'))
        / ($input.getAttribute('max') - $input.getAttribute('min'));
    const titlePos = pos * Math.max(0, $input.offsetWidth - thumbWidth);
    $tooltip.style.insetInlineStart = `${titlePos}px`;
    $sliderFill.style.width = `${titlePos + thumbWidth / 2}px`;
  }

  // Implements the slider logic.
  function sliderFunctionality() {
    const input = block.querySelector('input[type=range]');
    const sliderFill = block.querySelector('.slider-fill');
    const tooltip = block.querySelector('.tooltip');
    const tooltipText = block.querySelector('.tooltip--text');
    const tooltipImg = block.querySelector('.tooltip--image');
    const textarea = block.querySelector('.slider-comment textarea');
    const textareaLabel = block.querySelector('.slider-comment label');
    const stars = Array.from(block.querySelectorAll('.stars'));
    const submit = block.querySelector('input[type=submit]');
    const scrollAnchor = block.querySelector('.ratings-scroll-anchor');
    const commentBox = block.querySelector('.slider-comment');
    const syncSubmitDisabledState = () => {
      const shouldDisable = textarea.hasAttribute('required') && textarea.value.trim() === '';
      if (shouldDisable === (submit.getAttribute('aria-disabled') === 'true')) return;
      if (shouldDisable) submit.setAttribute('aria-disabled', 'true');
      else submit.removeAttribute('aria-disabled');
    };
    const updateSliderPresentation = ({ text, img }) => {
      input.setAttribute('aria-valuetext', `${input.value} ${text}`);
      tooltipText.textContent = text;
      tooltipImg.replaceChildren(img);
      updateSliderStyle(input.value);
    };
    // Updates the value of the slider and tooltip.
    const updateSliderValue = () => {
      const selectedRating = ratings[input.valueAsNumber - 1];
      updateSliderPresentation(selectedRating);
      textareaLabel.textContent = selectedRating.textareaLabel;
      textarea.setAttribute('placeholder', selectedRating.textareaInside);
      if (selectedRating.feedbackRequired) {
        textarea.setAttribute('required', 'true');
      } else {
        textarea.removeAttribute('required');
      }
      ratings.forEach((obj) => block.classList.remove(obj.class));
      block.classList.add(selectedRating.class, 'rated');
      commentBox.classList.add('comment--appear', 'submit--appear');
      commentBox.inert = false;
      localStorage.setItem(
        `ccxActionRatingsFeedback${sheetCamelCase}`,
        `${input.value},${textarea.value}`,
      );
      syncSubmitDisabledState();
    };
    // Slider event listeners.
    input.addEventListener('input', updateSliderValue);
    let firstTimeInteract = true;
    const scrollToScrollAnchor = () => {
      if (firstTimeInteract) {
        setTimeout(() => {
          scrollAnchor.scrollIntoViewIfNeeded(false);
        }, 450); // Allows for comment slide animation.
        firstTimeInteract = false;
      } else {
        scrollAnchor.scrollIntoViewIfNeeded(false);
      }
    };
    input.addEventListener('change', scrollToScrollAnchor);
    ['mousedown', 'touchstart'].forEach((event) => {
      input.addEventListener(event, () => {
        tooltip.style.transition = 'none';
        sliderFill.style.transition = 'none';
      });
    });
    ['mouseup', 'touchend'].forEach((event) => {
      input.addEventListener(event, () => {
        tooltip.style.transition = 'inset-inline-start .3s';
        sliderFill.style.transition = 'width .3s';
        if (commentBox.inert) updateSliderValue();
        if (textarea.value !== '') {
          submit.focus({ preventScroll: true });
        }
        scrollToScrollAnchor();
      });
    });
    window.addEventListener('resize', () => {
      updateSliderStyle(input.value);
    });
    stars.forEach((star, index) => {
      star.addEventListener('click', () => {
        input.value = index + 1;
        updateSliderValue();
        scrollToScrollAnchor();
      });
    });
    // Get text from localStorage if they navigated away after typing then came back
    textarea.addEventListener('keyup', () => {
      localStorage.setItem(
        `ccxActionRatingsFeedback${sheetCamelCase}`,
        `${input.value},${textarea.value}`,
      );
      syncSubmitDisabledState();
    });
    textarea.addEventListener('input', syncSubmitDisabledState);
    updateSliderPresentation(ratings[input.valueAsNumber - 1]);
    const ccxActionRatingsFeedback = localStorage.getItem(
      `ccxActionRatingsFeedback${sheetCamelCase}`,
    );
    if (ccxActionRatingsFeedback) {
      const match = ccxActionRatingsFeedback.match(/([^,]*),((.|\n)*)/);
      const localStorageRating = match[1];
      const localStoragetext = match[2];
      if (localStoragetext && localStoragetext !== '') {
        textarea.value = localStoragetext;
        input.value = localStorageRating;
        updateSliderValue();
      }
    }
    syncSubmitDisabledState();
  }

  // Decorates the rating Form and Slider HTML.
  async function decorateRatingSlider(title) {
    const headingWrapper = createTag('div', { class: 'ratings-heading' });
    const heading = createTag(headingTag, { id: toClassName(title) });
    heading.textContent = title;
    headingWrapper.appendChild(heading);
    const stars = await getCurrentRatingStars(
      ratingAverage,
      ratingTotal,
      showRatingAverage,
      votesText,
    );
    headingWrapper.appendChild(stars);
    block.appendChild(headingWrapper);
    const section = block.closest('.section');
    const form = createTag('form');
    block.appendChild(form);
    const slider = createTag('div', { class: 'slider' });
    form.appendChild(slider);
    const input = createTag('input', {
      type: 'range',
      name: 'rating',
      id: 'rating',
      min: '1',
      max: '5',
      step: '1',
      value: '4',
      'aria-labelledby': toClassName(title),
    });
    slider.appendChild(input);
    // Initial state of the slider:
    slider.appendChild(createTag('div', { class: 'slider-fill' }));
    slider.insertAdjacentHTML(
      'beforeend',
      /* html */ `
      <div class="tooltip">
        <div>
          <span class="tooltip--text"></span>
          <div class="tooltip--image">
         
          <div>
        </div>
      </div>
    `,
    );
    form.insertAdjacentHTML(
      'beforeend',
      /* html */ `
      <div class="slider-bottom">
        <div class="vertical-line"><button type="button" aria-label="1" class="stars one-star"></button></div>
        <div class="vertical-line"><button type="button" aria-label="2" class="stars two-stars"></button></div>
        <div class="vertical-line"><button type="button" aria-label="3" class="stars three-stars"></button></div>
        <div class="vertical-line"><button type="button" aria-label="4" class="stars four-stars"></button></div>
        <div class="vertical-line"><button type="button" aria-label="5" class="stars five-stars"></button></div>
      </div>
      <div class="slider-comment" inert>
        <label for="comment"></label>
        <textarea id="comment" name="comment" rows="4" placeholder=""></textarea>
        <input type="submit" value="${submitButtonText}">
      </div>
      <div class="ratings-scroll-anchor"></div>
    `,
    );
    populateStars(1, 'star', form.querySelector('.one-star'));
    populateStars(2, 'star', form.querySelector('.two-stars'));
    populateStars(3, 'star', form.querySelector('.three-stars'));
    populateStars(4, 'star', form.querySelector('.four-stars'));
    populateStars(5, 'star', form.querySelector('.five-stars'));

    // Form-submit event listener.
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (form.querySelector('.slider-comment').inert) return;
      if (form.querySelector('[type=submit]')?.getAttribute('aria-disabled') === 'true') return;
      const rating = input.value;
      const comment = form.querySelector('#comment').value;
      await submitRating(sheet, rating, comment);
      localStorage.removeItem(`ccxActionRatingsFeedback${sheetCamelCase}`);
      block.innerHTML = `
      <${headingTag} id="${toClassName(submissionTitle)}">${submissionTitle}</${headingTag}>
      <div class="no-slider">
        <p>${submissionText}</p>
      </div>`;
      block.classList.add('submitted');
      if (window.scrollY > section.offsetTop) {
        window.scrollTo(0, section.offsetTop - getFixedTopOffset());
      }
    });
    sliderFunctionality();
  }

  // Decorate block state when user is not allowed to rate (already rated / hasn't used block)
  async function decorateCannotRateBlock(title, paragraph, actionLink = null) {
    const headingWrapper = createTag('div', { class: 'ratings-heading' });
    const heading = createTag(headingTag, { id: toClassName(title) });
    heading.textContent = title;
    headingWrapper.appendChild(heading);
    try {
      const stars = await getCurrentRatingStars(
        ratingAverage,
        ratingTotal,
        showRatingAverage,
        votesText,
      );
      if (stars && stars instanceof Node) {
        headingWrapper.appendChild(stars);
      } else {
        window.lana?.log('Invalid stars element returned from getCurrentRatingStars', { tags: 'ratings', severity: 'error' });
      }
    } catch (error) {
      window.lana?.log(`Error creating rating stars: ${error?.message || error}`, { tags: 'ratings', severity: 'error' });
    }
    block.appendChild(headingWrapper);
    const textAndCTA = createTag('div', { class: 'no-slider' });
    const p = createTag('p');
    p.textContent = paragraph;
    textAndCTA.appendChild(p);
    if (actionLink) textAndCTA.appendChild(actionLink);
    block.appendChild(textAndCTA);
  }

  block.replaceChildren();
  if (hasRated(sheet)) {
    await decorateCannotRateBlock(alreadySubmittedTitle, alreadySubmittedText);
    block.classList.add('submitted');
  } else if (determineActionUsed(actionSegments)) {
    await decorateRatingSlider(actionTitle);
  } else {
    await decorateCannotRateBlock(actionTitle, actionNotUsedText, cta);
  }

  if (ratingAverage || ratingTotal) {
    block.classList.add('ratings_received');
    buildSchema(ratingAverage, ratingTotal);
  }
}
