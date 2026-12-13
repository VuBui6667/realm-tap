package btcrelay

import btcspv "gno.land/p/realmtap/btcspv"

// Network: Bitcoin mainnet. scripts/deploy_onyx.sh replaces this file with
// networks/<name>.gno.txt when deploying a relay for another network.
//
// Checkpoint: block 977760 (0000000000000000000141189eb49e8b217f8e8dc9871358c4661d9f13f345cc),
// the first block of a difficulty period (977760 % 2016 == 0).
const (
	keepWindow = 288 // blocks kept; older ones are pruned (about two days)
	pruneSlack = 32  // prune only once this many extra blocks pile up, so deletes are batched

	checkpointHeight = 977760
	checkpointHeader = "0040bf31bfddb3ed4ce890a6cd46f25dfc6c8b324096898e894c01000000000000000000a65c6dc9d964e093e833374e7905849eef42f34000bc039f960f9e2d8c4d5edc6012096ba3f00117c42a2697"
)

var params = btcspv.Mainnet()

// Timestamps of blocks 977750..977759 (the 10 before the checkpoint), so the
// median-time-past rule sees full 11-block windows from the first header on.
var checkpointPrevTimes = []uint32{
	1795751907, 1795753017, 1795753859, 1795755387, 1795755332,
	1795755545, 1795755826, 1795755860, 1795756244, 1795756591,
}
