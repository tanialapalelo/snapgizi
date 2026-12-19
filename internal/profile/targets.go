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
	fatPermille        = 275 // fat is 27.5% of calories (spec: about 25-30%)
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
	Kcal         int
	ProteinG     int
	CarbsTenthsG int // grams × 10
	FatTenthsG   int // grams × 10
	KcalWhy      string
	ProteinWhy   string
	CarbsWhy     string
	FatWhy       string
}

// Macros splits a calorie target into fat and carbs around a protein target.
// Fat is fatPermille of the calories at 9 kcal/g; carbs are the calories left
// after protein (4 kcal/g) and fat, at 4 kcal/g, never below zero. Both come
// back in tenths of a gram, rounded once.
func Macros(kcal, proteinG int) (carbsTenthsG, fatTenthsG int) {
	// fat g × 10 = kcal × permille/1000 / 9 × 10
	fatTenthsG = roundTo(kcal*fatPermille, 900)
	// carbs g × 10 = (kcal − 4·protein − 0.9·fatTenths) / 4 × 10
	carbsTenthsG = max(0, roundTo(10*kcal-40*proteinG-9*fatTenthsG, 4))
	return carbsTenthsG, fatTenthsG
}

// Tenths formats tenths of a gram as "12.3".
func Tenths(n int) string { return fmt.Sprintf("%d.%d", n/10, n%10) }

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
	carbs, fat := Macros(kcal, protein)
	return Suggestion{
		Kcal:         kcal,
		ProteinG:     protein,
		CarbsTenthsG: carbs,
		FatTenthsG:   fat,
		KcalWhy:      why,
		ProteinWhy:   fmt.Sprintf("%d g is 1.8 g per kg of your body weight, a high protein level to protect muscle.", protein),
		CarbsWhy:     fmt.Sprintf("%s g is what is left of your %d kcal after protein and fat, at 4 kcal per gram.", Tenths(carbs), kcal),
		FatWhy:       fmt.Sprintf("%s g is about 27.5%% of your calories, at 9 kcal per gram.", Tenths(fat)),
	}
}

// roundTo returns n/d rounded to the nearest whole number (halves go up).
func roundTo(n, d int) int {
	return (2*n + d) / (2 * d)
}
