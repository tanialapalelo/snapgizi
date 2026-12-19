// Package profile holds what the app knows about a person's body and goal, and
// the calorie and protein targets suggested from it.
package profile

import "fmt"

// Sex, Activity and Goal are the allowed answers on the onboarding form.
type (
	Sex      string
	Activity string
	Goal     string
)

const (
	Male   Sex = "male"
	Female Sex = "female"

	Sedentary  Activity = "sedentary"
	Light      Activity = "light"
	Moderate   Activity = "moderate"
	VeryActive Activity = "very_active"

	LoseFat  Goal = "lose_fat"
	Maintain Goal = "maintain"
)

// Constants of the suggestion. They are a common starting point, not medical
// advice; the user can edit the result.
const (
	deficitPercent     = 20 // "lose fat" eats this much below maintenance
	proteinPerKgTenths = 18 // 1.8 g of protein per kg of body weight
	roundKcalTo        = 10
	floorKcalMale      = 1500
	floorKcalFemale    = 1200
	maleOffset100      = 500    // Mifflin-St Jeor "+5", times 100
	femaleOffset100    = -16100 // Mifflin-St Jeor "-161", times 100
)

// activityFactors are the usual activity multipliers. Permille keeps the maths
// in integers; label is what the "why" line shows.
var activityFactors = map[Activity]struct {
	permille int
	label    string
}{
	Sedentary:  {1200, "1.2"},
	Light:      {1375, "1.375"},
	Moderate:   {1550, "1.55"},
	VeryActive: {1725, "1.725"},
}

// Stats are the answers on the onboarding form. Weight is in tenths of a kg
// (70.5 kg = 705).
type Stats struct {
	Sex            Sex
	Age            int
	HeightCm       int
	WeightTenthsKg int
	Activity       Activity
	Goal           Goal
}

// Suggestion is a pair of targets with a one-line reason for each.
type Suggestion struct {
	Kcal       int
	ProteinG   int
	KcalWhy    string
	ProteinWhy string
}

// Suggest returns targets for valid stats: maintenance by Mifflin-St Jeor times
// an activity factor, minus a modest deficit for fat loss (never below a floor),
// and a high protein default per kg.
func Suggest(s Stats) Suggestion {
	// Mifflin-St Jeor, times 100: 10*kg + 6.25*cm - 5*age + (5 or -161).
	bmr100 := 100*s.WeightTenthsKg + 625*s.HeightCm - 500*s.Age
	if s.Sex == Male {
		bmr100 += maleOffset100
	} else {
		bmr100 += femaleOffset100
	}
	// kcal = bmr100 × permille / 100_000; each target is rounded once, at the end.
	factor := activityFactors[s.Activity]
	maintenance := roundTo(bmr100*factor.permille, 100_000*roundKcalTo) * roundKcalTo

	kcal := maintenance
	why := fmt.Sprintf("About %d kcal keeps your weight steady (Mifflin-St Jeor estimate × %s activity).",
		maintenance, factor.label)
	if s.Goal == LoseFat {
		kcal = roundTo(bmr100*factor.permille*(100-deficitPercent), 100_000*100*roundKcalTo) * roundKcalTo
		floor := floorKcalFemale
		if s.Sex == Male {
			floor = floorKcalMale
		}
		kcal = max(kcal, min(floor, maintenance))
		why = fmt.Sprintf("About %d kcal is %d%% below the %d kcal that keeps your weight steady, to lose fat at a gentle pace (never under %d).",
			kcal, deficitPercent, maintenance, floor)
	}

	protein := roundTo(s.WeightTenthsKg*proteinPerKgTenths, 100)
	return Suggestion{
		Kcal:       kcal,
		ProteinG:   protein,
		KcalWhy:    why,
		ProteinWhy: fmt.Sprintf("%d g is 1.8 g per kg of your body weight, a high protein level to protect muscle.", protein),
	}
}

// roundTo returns n/d rounded to the nearest whole number (halves go up).
func roundTo(n, d int) int {
	return (2*n + d) / (2 * d)
}
