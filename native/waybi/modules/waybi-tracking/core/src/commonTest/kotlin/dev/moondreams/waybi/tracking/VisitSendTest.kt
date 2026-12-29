package dev.moondreams.waybi.tracking

import kotlin.test.Test
import kotlin.test.assertEquals

class VisitSendTest {
    private fun run(puts: List<Int?>, read: VisitSend.Read = VisitSend.Read.ABSENT): Pair<VisitSend.Outcome, List<Boolean>> {
        val asked = mutableListOf<Boolean>()
        var i = 0
        val outcome = VisitSend.run(put = { fresh -> asked += fresh; puts[i++] }, read = { read })
        return outcome to asked
    }

    @Test fun writtenAtOnce() = assertEquals(VisitSend.Outcome.SENT, run(listOf(200)).first)

    @Test fun noAnswerWaits() = assertEquals(VisitSend.Outcome.WAITING, run(listOf(null)).first)

    @Test fun anExpiredTokenTriesAgainWithAFreshOneAndIsNotCountedAsSent() {
        val (outcome, asked) = run(listOf(401, 200))
        assertEquals(VisitSend.Outcome.SENT, outcome)
        assertEquals(listOf(false, true), asked)
    }

    @Test fun tokensThatStillDontWorkWaitOnThePhone() {
        // Refused twice, and the read back can't go through either: never counted as done.
        assertEquals(VisitSend.Outcome.WAITING, run(listOf(401, 401), VisitSend.Read.FAILED).first)
    }

    @Test fun aLostAnswerFindsTheVisitThere() {
        assertEquals(VisitSend.Outcome.ALREADY_THERE, run(listOf(401, 401), VisitSend.Read.THERE).first)
    }

    @Test fun aRealRefusalWithWorkingTokensEndsIt() {
        assertEquals(VisitSend.Outcome.REFUSED, run(listOf(403, 403), VisitSend.Read.ABSENT).first)
    }

    @Test fun aServerErrorWaitsWithoutASecondTry() {
        val (outcome, asked) = run(listOf(503))
        assertEquals(VisitSend.Outcome.WAITING, outcome)
        assertEquals(listOf(false), asked)
    }
}
