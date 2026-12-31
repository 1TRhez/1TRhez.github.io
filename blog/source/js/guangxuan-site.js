(function () {
  'use strict'

  var lab = document.querySelector('[data-gx-lab]')
  if (!lab) return

  // 数值来自仓库 README 的 28 张合成插画演示。技术分在两轮中都保持不变。
  var rounds = {
    warm: {
      bird: 73,
      sail: 70,
      message: '更常保留暖调画面。夕阳飞鸟审美分 73，月下孤帆审美分 70。'
    },
    cool: {
      bird: 64,
      sail: 71,
      message: '反过来，更常保留冷调画面。夕阳飞鸟审美分 64，月下孤帆审美分 71。'
    }
  }

  var buttons = lab.querySelectorAll('[data-gx-choice]')
  var birdScore = lab.querySelector('[data-gx-score="bird"]')
  var sailScore = lab.querySelector('[data-gx-score="sail"]')
  var birdBar = lab.querySelector('[data-gx-bar="bird"]')
  var sailBar = lab.querySelector('[data-gx-bar="sail"]')
  var birdTrial = lab.querySelector('[data-gx-trial="bird"]')
  var sailTrial = lab.querySelector('[data-gx-trial="sail"]')
  var live = lab.querySelector('[data-gx-live]')
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  function bump(el) {
    if (reduceMotion.matches || typeof el.animate !== 'function') return
    el.animate(
      [
        { transform: 'translateY(5px)', opacity: 0.45 },
        { transform: 'translateY(0)', opacity: 1 }
      ],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }
    )
  }

  function showRound(name) {
    var round = rounds[name]
    if (!round) return

    lab.dataset.scenario = name
    buttons.forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.gxChoice === name ? 'true' : 'false')
    })

    birdScore.textContent = round.bird
    sailScore.textContent = round.sail
    birdBar.style.width = round.bird + '%'
    sailBar.style.width = round.sail + '%'
    birdTrial.classList.toggle('is-leading', round.bird > round.sail)
    sailTrial.classList.toggle('is-leading', round.sail > round.bird)
    bump(birdScore)
    bump(sailScore)
    live.textContent = round.message
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      showRound(button.dataset.gxChoice)
    })
  })
})()
