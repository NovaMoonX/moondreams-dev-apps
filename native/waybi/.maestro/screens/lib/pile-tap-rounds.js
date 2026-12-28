// How many rounds of real taps pin-piles.yaml makes: 10 on the phones where the first run missed and on Nova's phone
// size, 1 elsewhere. PHONE comes from scripts/ciFlows.sh; a local run without it makes 10.
const many = ['three-button', 'fold-unfolded', 'oneplus-12'];
const phone = typeof PHONE === 'undefined' ? '' : PHONE;
output.rounds = phone === '' || many.includes(phone) ? 10 : 1;
